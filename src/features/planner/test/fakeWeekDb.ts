import type { DayHours, Employee, Store, WeekAssignmentOverview, WeekOverview } from '../../../api/types'
import { OPEN_ALL_WEEK_DAYS, defaultAssignments, makeAssignment, makeOverview, makeStore } from './fixtures'

export type FakeWeek = {
  assignments?: WeekAssignmentOverview[]
  days?: DayHours[]
  source?: 'DEFAULT' | 'OVERRIDE'
  closed?: boolean
  closedAt?: string
  closedBy?: string
  /** Set by `publish()`: what each published employee was told (a signature of contract and shifts). */
  publication?: { at: string; by: string; snapshot: Record<string, { name: string; signature: string }> }
}

const signature = (a: WeekAssignmentOverview) =>
  JSON.stringify([a.contractedHours, a.shifts.map((s) => [s.dayOfWeek, s.startTime, s.endTime]).sort()])

/**
 * In-memory backend state of the planner tests: stores, and the plan of each (store, year, week).
 * Weeks without an entry fall back to `fallback` (open default hours and two assignments by default).
 * Assignment writes (`assignEmployee`, `updateAssignment`, `removeAssignment`) change the plan in place; shifts (#16) extend it.
 */
export class FakeWeekDb {
  stores: Store[]
  private readonly weeks = new Map<string, FakeWeek>()
  /** Employees offered by the assignment picker (`GET /employees`). */
  employees: Employee[] = []
  private nextId = 1
  /** Every overview request received, as "storeId/year/week". */
  readonly overviewRequests: string[] = []
  /** The store's default hours, restored when an override is deleted. */
  defaultDays: DayHours[] = OPEN_ALL_WEEK_DAYS
  fallback: FakeWeek = { assignments: defaultAssignments(), days: OPEN_ALL_WEEK_DAYS }

  constructor(stores: Store[] = [makeStore()]) {
    this.stores = stores
  }

  private key(storeId: string, year: number, week: number) {
    return `${storeId}/${year}/${week}`
  }

  setWeek(storeId: string, year: number, week: number, plan: FakeWeek) {
    this.weeks.set(this.key(storeId, year, week), plan)
  }

  hasStore(storeId: string) {
    return this.stores.some((store) => store.id === storeId)
  }

  overview(storeId: string, year: number, week: number): WeekOverview {
    this.overviewRequests.push(this.key(storeId, year, week))
    const plan = this.weeks.get(this.key(storeId, year, week)) ?? this.fallback
    const published = plan.publication
    const current = plan.assignments ?? []
    // Like the backend (PublicationDiff): changed = new since publication, or contracted hours (numeric) or the sorted
    // shifts (day, start, end; ids ignored) differ. Deleting and recreating an identical shift is not a change.
    const assignments = current.map((a) => ({
      ...a,
      changedSincePublication: published ? published.snapshot[a.employeeId]?.signature !== signature(a) : false,
    }))
    const removedEmployees = published
      ? Object.entries(published.snapshot)
          .filter(([employeeId]) => !current.some((a) => a.employeeId === employeeId))
          .map(([employeeId, { name }]) => ({ employeeId, employeeName: name }))
      : []
    return makeOverview({
      storeId,
      year,
      week,
      assignments,
      published: published !== undefined,
      publishedAt: published?.at ?? null,
      publishedBy: published?.by ?? null,
      changedSincePublication: assignments.some((a) => a.changedSincePublication) || removedEmployees.length > 0,
      removedEmployees,
      schedule: { source: plan.source ?? 'DEFAULT', days: plan.days ?? OPEN_ALL_WEEK_DAYS },
      closed: plan.closed ?? false,
      closedAt: plan.closed ? (plan.closedAt ?? '2026-12-01T10:00:00Z') : null,
      closedBy: plan.closed ? (plan.closedBy ?? 'admin') : null,
    })
  }

  /** The plan of a week, copied from the fallback on first access so writes never leak into other weeks. */
  private plan(storeId: string, year: number, week: number): FakeWeek {
    const key = this.key(storeId, year, week)
    let plan = this.weeks.get(key)
    if (!plan) {
      plan = { ...this.fallback, assignments: [...(this.fallback.assignments ?? [])] }
      this.weeks.set(key, plan)
    }
    return plan
  }

  /**
   * Publishes the week and returns the ids of the employees to notify (new, changed or removed since the last
   * publication; every assignee the first time), as the backend does.
   */
  publish(storeId: string, year: number, week: number, by = 'admin', at = '2026-12-08T11:00:00Z'): string[] {
    const plan = this.plan(storeId, year, week)
    const current = plan.assignments ?? []
    const before = plan.publication?.snapshot
    const notified = [
      ...current.filter((a) => !before || before[a.employeeId]?.signature !== signature(a)).map((a) => a.employeeId),
      ...Object.keys(before ?? {}).filter((id) => !current.some((a) => a.employeeId === id)),
    ]
    plan.publication = {
      at,
      by,
      snapshot: Object.fromEntries(current.map((a) => [a.employeeId, { name: a.employeeName, signature: signature(a) }])),
    }
    return notified
  }

  isPublished(storeId: string, year: number, week: number): boolean {
    return this.plan(storeId, year, week).publication !== undefined
  }

  isClosed(storeId: string, year: number, week: number): boolean {
    return this.plan(storeId, year, week).closed ?? false
  }

  setWeekClosed(storeId: string, year: number, week: number, closedBy = 'admin', closedAt = '2026-12-08T10:00:00Z') {
    Object.assign(this.plan(storeId, year, week), { closed: true, closedBy, closedAt })
  }

  /** Creates or replaces the override of a week (the effective schedule becomes `days`, source `OVERRIDE`). */
  setOverride(storeId: string, year: number, week: number, days: DayHours[]) {
    const plan = this.plan(storeId, year, week)
    plan.days = days
    plan.source = 'OVERRIDE'
  }

  /** Removes the override of a week; `false` when it had none. The week goes back to the default hours. */
  clearOverride(storeId: string, year: number, week: number): boolean {
    const plan = this.plan(storeId, year, week)
    if (plan.source !== 'OVERRIDE') return false
    plan.days = this.defaultDays
    plan.source = 'DEFAULT'
    return true
  }

  /** Adds an assignment (version 0); `undefined` when the employee is already in the week. */
  assignEmployee(storeId: string, year: number, week: number, employee: Employee, contractedHours?: number) {
    const plan = this.plan(storeId, year, week)
    if (plan.assignments?.some((a) => a.employeeId === employee.id)) return undefined
    const assignment = makeAssignment({
      id: `new-${this.nextId++}`,
      employeeId: employee.id,
      employeeName: employee.name,
      contractedHours: contractedHours ?? employee.defaultContractedHours,
    })
    plan.assignments = [...(plan.assignments ?? []), assignment].sort((a, b) => a.employeeName.localeCompare(b.employeeName))
    return assignment
  }

  /** Where an assignment lives: its week plan and the assignment itself. */
  findAssignment(id: string): { plan: FakeWeek; assignment: WeekAssignmentOverview; storeId: string } | undefined {
    for (const [key, plan] of this.weeks) {
      const assignment = plan.assignments?.find((a) => a.id === id)
      if (assignment) return { plan, assignment, storeId: key.split('/')[0] }
    }
    for (const assignment of this.fallback.assignments ?? []) {
      if (assignment.id === id) return { plan: this.fallback, assignment, storeId: '' }
    }
    return undefined
  }

  /** Sets the contracted hours and bumps the version (the caller checked `If-Match`). */
  updateAssignment(id: string, contractedHours: number): WeekAssignmentOverview | undefined {
    const found = this.findAssignment(id)
    if (!found) return undefined
    const updated = {
      ...found.assignment,
      contractedHours,
      difference: found.assignment.plannedHours - contractedHours,
      version: found.assignment.version + 1,
    }
    found.plan.assignments = found.plan.assignments?.map((a) => (a.id === id ? updated : a))
    return updated
  }

  /** Removes an assignment together with its shifts. */
  removeAssignment(id: string): boolean {
    const found = this.findAssignment(id)
    if (!found) return false
    found.plan.assignments = found.plan.assignments?.filter((a) => a.id !== id)
    return true
  }

  /** Another session changed the assignment: its version moves on without the client knowing. */
  bumpAssignmentVersion(id: string) {
    const found = this.findAssignment(id)
    if (found) found.plan.assignments = found.plan.assignments?.map((a) => (a.id === id ? { ...a, version: a.version + 1 } : a))
  }
}
