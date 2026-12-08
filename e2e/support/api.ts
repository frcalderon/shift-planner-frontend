import { request, type APIRequestContext } from '@playwright/test'
import { apiUrl, credentialsFor, keycloakRealm, keycloakUrl, type E2eRole } from './env'

type Versioned = { id: string; version: number }
export type StoreData = Versioned & { name: string }
export type EmployeeData = Versioned & { name: string; email: string }
export type AssignmentData = Versioned & { storeId: string; employeeId: string }

/** Unique prefix of every record a run creates (`e2e-<timestamp>`), so runs never collide. */
export const runPrefix = `e2e-${Date.now()}-${process.pid}`
/** Shared by every TestApi of the run: specs that leave records behind (closed weeks) must not reuse a name. */
let nameCounter = 0

/** Gets an access token for a dev user with the public `shift-planner-cli` client (password grant). */
async function fetchToken(role: E2eRole): Promise<string> {
  const { username, password } = credentialsFor(role)
  const context = await request.newContext()
  try {
    const response = await context.post(`${keycloakUrl}/realms/${keycloakRealm}/protocol/openid-connect/token`, {
      form: { client_id: 'shift-planner-cli', grant_type: 'password', username, password },
    })
    if (!response.ok()) throw new Error(`Token request failed with status ${response.status()}`)
    return ((await response.json()) as { access_token: string }).access_token
  } finally {
    await context.dispose()
  }
}

/**
 * Test-data helper that talks to the REST API as a dev user. Everything it creates is tracked and removed by
 * `cleanup()` (call it in `afterAll`), children before parents.
 */
export class TestApi {
  private readonly stores: StoreData[] = []
  private readonly employees: EmployeeData[] = []
  private readonly assignments: AssignmentData[] = []
  /** The manager whose store assignments this helper changed, with the ids to restore in `cleanup()`. */
  private managerAssignment: { managerId: string; original: string[] } | undefined

  private readonly context: APIRequestContext

  private constructor(context: APIRequestContext) {
    this.context = context
  }

  static async create(role: E2eRole = 'admin'): Promise<TestApi> {
    const token = await fetchToken(role)
    const context = await request.newContext({
      baseURL: `${apiUrl}/`,
      extraHTTPHeaders: { Authorization: `Bearer ${token}` },
    })
    return new TestApi(context)
  }

  /** A unique name, e.g. `e2e-1733650000000-store-1`. */
  uniqueName(kind: string): string {
    nameCounter += 1
    return `${runPrefix}-${kind}-${nameCounter}`
  }

  async createStore(name = this.uniqueName('store')): Promise<StoreData> {
    const store = await this.post<StoreData>('stores', { name })
    this.stores.push(store)
    return store
  }

  async createEmployee(name = this.uniqueName('employee'), defaultContractedHours = 40): Promise<EmployeeData> {
    // Emails are unique: derive it from the (unique) name.
    const employee = await this.post<EmployeeData>('employees', {
      name,
      email: `${name}@example.com`,
      defaultContractedHours,
    })
    this.employees.push(employee)
    return employee
  }

  async createAssignment(
    storeId: string,
    employeeId: string,
    year: number,
    week: number,
    contractedHours?: number,
  ): Promise<AssignmentData> {
    const assignment = await this.post<AssignmentData>(`stores/${storeId}/weeks/${year}/${week}/assignments`, {
      employeeId,
      ...(contractedHours === undefined ? {} : { contractedHours }),
    })
    this.assignments.push(assignment)
    return assignment
  }

  /** Replaces the default weekly hours of a store: Monday to Friday open `opensAt`-`closesAt`, the weekend closed. */
  async setDefaultHours(storeId: string, opensAt = '09:00', closesAt = '21:00'): Promise<void> {
    const days = [1, 2, 3, 4, 5, 6, 7].map((dayOfWeek) =>
      dayOfWeek <= 5
        ? { dayOfWeek, closed: false, opensAt, closesAt }
        : { dayOfWeek, closed: true, opensAt: null, closesAt: null },
    )
    await this.send('PUT', `stores/${storeId}/default-hours`, { days })
  }

  /** Creates a shift of an assignment (deleted with its assignment by `cleanup()`). */
  async createShift(assignmentId: string, dayOfWeek: number, startTime: string, endTime: string): Promise<void> {
    await this.post('shifts', { assignmentId, dayOfWeek, startTime, endTime })
  }

  /**
   * Assigns a store to the `manager` dev user (admin only: the backend restricts managers to their assigned stores).
   * The manager's previous assignments are restored by `cleanup()`.
   */
  async assignStoreToManager(storeId: string): Promise<void> {
    const { managerId, storeIds } = await this.rememberManagerAssignment()
    await this.send('PUT', `managers/${encodeURIComponent(managerId)}/stores`, { storeIds: [...storeIds, storeId] })
  }

  /**
   * Records the `manager` dev user's current store assignment so `cleanup()` restores it, for tests that change it
   * through the UI. Returns the manager id and the current store ids.
   */
  async rememberManagerAssignment(): Promise<{ managerId: string; storeIds: string[] }> {
    const { username } = credentialsFor('manager')
    const managers = await this.get<{ id: string; username: string }[]>('managers')
    const manager = managers.find((item) => item.username === username)
    if (!manager) throw new Error(`Manager "${username}" not found`)
    const current = await this.get<{ storeIds: string[] }>(`managers/${encodeURIComponent(manager.id)}/stores`)
    this.managerAssignment ??= { managerId: manager.id, original: current.storeIds }
    return { managerId: manager.id, storeIds: current.storeIds }
  }

  /**
   * Safety net for stores created through the UI (not tracked by this helper): deletes the stores with these exact
   * names, if they still exist (the test normally deleted them already). Names are unique per run.
   */
  async removeStoresNamed(...names: string[]): Promise<void> {
    const response = await this.context.get('stores?size=100')
    if (!response.ok()) return
    const { content } = (await response.json()) as { content: (Versioned & { name: string })[] }
    for (const store of content.filter((item) => names.includes(item.name))) await this.remove('stores', store)
  }

  /**
   * Safety net for employees created through the UI (not tracked by this helper): deletes the employees with these
   * exact emails (case-insensitive), if they still exist. Emails are unique per run.
   */
  async removeEmployeesWithEmail(...emails: string[]): Promise<void> {
    const wanted = emails.map((email) => email.toLowerCase())
    const response = await this.context.get('employees?size=100')
    if (!response.ok()) return
    const { content } = (await response.json()) as { content: (Versioned & { email: string })[] }
    for (const employee of content.filter((item) => wanted.includes(item.email.toLowerCase()))) {
      await this.remove('employees', employee)
    }
  }

  /** Deletes everything this helper created (assignments, then employees and stores) and disposes the client. */
  async cleanup(): Promise<void> {
    const errors: string[] = []
    const removeAll = async (collection: string, items: Versioned[]) => {
      for (const item of items.splice(0).reverse()) {
        try {
          await this.remove(collection, item)
        } catch (error) {
          errors.push(error instanceof Error ? error.message : String(error))
        }
      }
    }
    try {
      if (this.managerAssignment) {
        const { managerId, original } = this.managerAssignment
        try {
          await this.send('PUT', `managers/${encodeURIComponent(managerId)}/stores`, { storeIds: original })
        } catch (error) {
          errors.push(error instanceof Error ? error.message : String(error))
        }
      }
      await removeAll('assignments', this.assignments)
      await removeAll('employees', this.employees)
      await removeAll('stores', this.stores)
    } finally {
      await this.context.dispose()
    }
    if (errors.length > 0) {
      throw new Error(`Cleanup failed for ${errors.length} record(s):\n${errors.join('\n')}`)
    }
  }

  private async get<T>(path: string): Promise<T> {
    const response = await this.context.get(path)
    if (!response.ok()) throw new Error(`GET ${path} failed with status ${response.status()}: ${await response.text()}`)
    return (await response.json()) as T
  }

  private async send(method: 'PUT', path: string, data: unknown): Promise<void> {
    const response = await this.context.fetch(path, { method, data })
    if (!response.ok()) {
      throw new Error(`${method} ${path} failed with status ${response.status()}: ${await response.text()}`)
    }
  }

  private async post<T>(path: string, data: unknown): Promise<T> {
    const response = await this.context.post(path, { data })
    if (!response.ok()) {
      throw new Error(`POST ${path} failed with status ${response.status()}: ${await response.text()}`)
    }
    return (await response.json()) as T
  }

  /** Best effort: the record may already be gone (deleted by the test, or with its parent). */
  private async remove(collection: string, item: Versioned): Promise<void> {
    const url = `${collection}/${item.id}`
    const current = await this.context.get(url)
    if (current.status() === 404) return
    const version = current.ok() ? ((await current.json()) as Versioned).version : item.version
    const response = await this.context.delete(url, { headers: { 'If-Match': String(version) } })
    if (!response.ok() && response.status() !== 404) {
      throw new Error(`DELETE ${url} failed with status ${response.status()}: ${await response.text()}`)
    }
  }
}
