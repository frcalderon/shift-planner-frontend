import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { STALE_VERSION_MESSAGE } from '../../api/errorMessages'
import type { Employee } from '../../api/types'
import { QueryProvider } from '../../app/QueryProvider'
import { config } from '../../config'
import { renderRoute } from '../../test/render'
import { server } from '../../test/server'

// The shared `api` asks Keycloak for a token: answer with a fake one.
vi.mock('../../auth/keycloak', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../auth/keycloak')>()),
  getAccessToken: async () => 'test-token',
}))

const url = (path: string) => `${config.apiBaseUrl}${path}`
const problem = (body: object, status: number) =>
  HttpResponse.json(body, { status, headers: { 'Content-Type': 'application/problem+json' } })

const makeEmployee = (overrides: Partial<Employee> = {}): Employee => ({
  id: 'e1',
  name: 'Ana Lopez',
  email: 'ana@example.com',
  defaultContractedHours: 37.5,
  currentBalance: 0,
  version: 3,
  createdAt: '2026-01-01T00:00:00Z',
  createdBy: 'system',
  updatedAt: '2026-01-01T00:00:00Z',
  updatedBy: 'system',
  ...overrides,
})

const pageOf = (content: Employee[], number = 0, totalPages = 1) => ({
  content,
  page: { number, size: 20, totalElements: content.length, totalPages },
})

// The detail page also loads the balance movements: none by default (the balance feature has its own tests).
beforeEach(() => {
  server.use(http.get(url('/employees/:id/balance/movements'), () => HttpResponse.json(pageOf([]))))
})

describe('employees list', () => {
  it('shows name, email, contracted hours and a signed balance', async () => {
    server.use(
      http.get(url('/employees'), () =>
        HttpResponse.json(
          pageOf([
            makeEmployee({ currentBalance: 2.5 }),
            makeEmployee({ id: 'e2', name: 'Bruno Diaz', email: 'bruno@example.com', defaultContractedHours: 40, currentBalance: -1.25 }),
            makeEmployee({ id: 'e3', name: 'Carla Ruiz', email: 'carla@example.com', currentBalance: 0 }),
          ]),
        ),
      ),
    )
    renderRoute('/employees')
    expect(await screen.findByRole('link', { name: 'Ana Lopez' })).toHaveAttribute('href', '/employees/e1')
    const ana = screen.getByRole('row', { name: /Ana Lopez/ })
    expect(within(ana).getByText('ana@example.com')).toBeInTheDocument()
    expect(within(ana).getByText('37.50 h')).toBeInTheDocument()
    const positive = within(ana).getByText('+2.50 h')
    expect(positive).toHaveClass('text-green-700')

    const bruno = screen.getByRole('row', { name: /Bruno Diaz/ })
    expect(within(bruno).getByText('40.00 h')).toBeInTheDocument()
    const negative = within(bruno).getByText('−1.25 h')
    expect(negative).toHaveClass('text-red-700')

    expect(within(screen.getByRole('row', { name: /Carla Ruiz/ })).getByText('0.00 h')).toBeInTheDocument()
    expect(screen.queryByRole('navigation', { name: 'Pagination' })).not.toBeInTheDocument()
  })

  it('paginates with 0-based page requests', async () => {
    const pages: (string | null)[] = []
    server.use(
      http.get(url('/employees'), ({ request }) => {
        const page = new URL(request.url).searchParams.get('page')
        pages.push(page)
        return HttpResponse.json(
          page === '1'
            ? pageOf([makeEmployee({ id: 'e21', name: 'Zeta Zed' })], 1, 2)
            : pageOf([makeEmployee({ name: 'Alpha Aa' })], 0, 2),
        )
      }),
    )
    const user = userEvent.setup()
    renderRoute('/employees')
    expect(await screen.findByText('Alpha Aa')).toBeInTheDocument()
    expect(screen.getByText('Page 1 of 2')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Next' }))
    expect(await screen.findByText('Zeta Zed')).toBeInTheDocument()
    expect(screen.getByText('Page 2 of 2')).toBeInTheDocument()
    expect(pages).toEqual(['0', '1'])
  })

  it('opens on the page given in the URL (1-based)', async () => {
    server.use(
      http.get(url('/employees'), ({ request }) =>
        HttpResponse.json(
          new URL(request.url).searchParams.get('page') === '1' ? pageOf([makeEmployee({ name: 'Zeta Zed' })], 1, 2) : pageOf([], 0, 2),
        ),
      ),
    )
    renderRoute('/employees?page=2')
    expect(await screen.findByText('Zeta Zed')).toBeInTheDocument()
    expect(screen.getByText('Page 2 of 2')).toBeInTheDocument()
  })

  it('shows an empty state with a create action', async () => {
    server.use(http.get(url('/employees'), () => HttpResponse.json(pageOf([]))))
    const user = userEvent.setup()
    renderRoute('/employees')
    expect(await screen.findByText('No employees yet')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Create an employee' }))
    expect(screen.getByRole('dialog', { name: 'New employee' })).toBeInTheDocument()
  })

  it('shows an error state and retries', async () => {
    let calls = 0
    server.use(
      http.get(url('/employees'), () =>
        ++calls === 1 ? problem({ status: 500, title: 'Boom' }, 500) : HttpResponse.json(pageOf([makeEmployee()])),
      ),
    )
    const user = userEvent.setup()
    renderRoute('/employees')
    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong')
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('Ana Lopez')).toBeInTheDocument()
  })
})

describe('create employee', () => {
  const openForm = async () => {
    const user = userEvent.setup()
    server.use(http.get(url('/employees'), () => HttpResponse.json(pageOf([]))))
    renderRoute('/employees')
    await user.click(await screen.findByRole('button', { name: 'New employee' }))
    const dialog = screen.getByRole('dialog', { name: 'New employee' })
    return {
      user,
      dialog,
      name: within(dialog).getByRole('textbox', { name: /Name/ }),
      email: within(dialog).getByRole('textbox', { name: /Email/ }),
      hours: within(dialog).getByRole('textbox', { name: /Default contracted hours/ }),
      submit: () => user.click(within(dialog).getByRole('button', { name: 'Create employee' })),
    }
  }

  it('validates on the client without calling the API, including 3 decimals', async () => {
    const post = vi.fn()
    server.use(http.post(url('/employees'), () => post()))
    const { user, dialog, name, email, hours, submit } = await openForm()
    await submit()
    expect(name).toHaveAccessibleDescription('Name is required.')
    expect(email).toHaveAccessibleDescription('Email is required.')
    expect(hours).toHaveAccessibleDescription(expect.stringContaining('Contracted hours are required.'))

    await user.type(name, 'Ana')
    await user.type(email, 'not-an-email')
    await user.type(hours, '37.123')
    await submit()
    expect(within(dialog).getByText('Enter a valid email address.')).toBeInTheDocument()
    expect(within(dialog).getByText('Use at most 2 decimal places.')).toBeInTheDocument()
    expect(post).not.toHaveBeenCalled()
  })

  it('maps 409 EMPLOYEE_EMAIL_TAKEN onto the email field and clears it on edit', async () => {
    server.use(
      http.post(url('/employees'), () =>
        problem({ status: 409, title: 'Conflict', code: 'EMPLOYEE_EMAIL_TAKEN', email: 'ana@example.com' }, 409),
      ),
    )
    const { user, dialog, name, email, hours, submit } = await openForm()
    await user.type(name, 'Ana')
    await user.type(email, 'ana@example.com')
    await user.type(hours, '40')
    await submit()
    expect(await within(dialog).findByText('Another employee already uses the email ana@example.com.')).toBeInTheDocument()
    expect(email).toBeInvalid()
    expect(email).toHaveAccessibleDescription('Another employee already uses the email ana@example.com.')
    expect(within(dialog).queryByRole('alert')).not.toBeInTheDocument()
    await user.type(email, 'x')
    expect(within(dialog).queryByText(/already uses/)).not.toBeInTheDocument()
  })

  it('shows the field errors of a 400 next to the inputs', async () => {
    server.use(
      http.post(url('/employees'), () =>
        problem(
          {
            status: 400,
            title: 'Validation failed',
            errors: [
              { field: 'name', code: 'NotBlank', message: 'bad' },
              { field: 'defaultContractedHours', code: 'Max', message: 'bad' },
            ],
          },
          400,
        ),
      ),
    )
    const { user, dialog, name, email, hours, submit } = await openForm()
    await user.type(name, 'Ana')
    await user.type(email, 'ana@example.com')
    await user.type(hours, '40')
    await submit()
    expect(await within(dialog).findByText('This field is required.')).toBeInTheDocument()
    expect(within(dialog).getByText('The value is too high.')).toBeInTheDocument()
    expect(name).toBeInvalid()
    expect(hours).toBeInvalid()
  })

  it('creates the employee, sends trimmed values and opens its detail page', async () => {
    let body: unknown
    server.use(
      http.post(url('/employees'), async ({ request }) => {
        body = await request.json()
        return HttpResponse.json(makeEmployee({ id: 'new', version: 0 }), { status: 201 })
      }),
      http.get(url('/employees/new'), () => HttpResponse.json(makeEmployee({ id: 'new', version: 0 }))),
    )
    const { user, name, email, hours, submit } = await openForm()
    await user.type(name, '  Ana Lopez ')
    await user.type(email, ' ana@example.com ')
    await user.type(hours, '37,5')
    await submit()
    expect(await screen.findByRole('heading', { level: 1, name: 'Ana Lopez' })).toBeInTheDocument()
    expect(body).toEqual({ name: 'Ana Lopez', email: 'ana@example.com', defaultContractedHours: 37.5 })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Notifications' })).toHaveTextContent('Employee "Ana Lopez" created.')
  })
})

describe('employee detail', () => {
  it('shows the data, the balance with its sign and the balance history section', async () => {
    server.use(
      http.get(url('/employees/e1'), () => HttpResponse.json(makeEmployee({ currentBalance: -3 }))),
    )
    renderRoute('/employees/e1')
    expect(await screen.findByRole('heading', { level: 1, name: 'Ana Lopez' })).toBeInTheDocument()
    expect(screen.getByText('ana@example.com')).toBeInTheDocument()
    expect(screen.getByText('37.50 h')).toBeInTheDocument()
    expect(screen.getByText('−3.00 h')).toHaveClass('text-red-700')
    expect(screen.getByRole('heading', { level: 2, name: 'Balance history' })).toBeInTheDocument()
  })

  it('shows a not-found state for a 404', async () => {
    server.use(http.get(url('/employees/missing'), () => problem({ status: 404, title: 'Not Found' }, 404)))
    renderRoute('/employees/missing')
    expect(await screen.findByText('Employee not found')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to employees' })).toHaveAttribute('href', '/employees')
  })

  it('shows an error state with retry for other failures', async () => {
    let calls = 0
    server.use(
      http.get(url('/employees/e1'), () =>
        ++calls === 1 ? problem({ status: 500, title: 'Boom' }, 500) : HttpResponse.json(makeEmployee()),
      ),
    )
    const user = userEvent.setup()
    renderRoute('/employees/e1')
    await user.click(await screen.findByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Ana Lopez' })).toBeInTheDocument()
  })
})

describe('edit employee', () => {
  it('saves with If-Match and shows the new data', async () => {
    let ifMatch: string | null = null
    let body: unknown
    let current = makeEmployee()
    server.use(
      http.get(url('/employees/e1'), () => HttpResponse.json(current)),
      http.put(url('/employees/e1'), async ({ request }) => {
        ifMatch = request.headers.get('If-Match')
        body = await request.json()
        current = makeEmployee({ name: 'Ana Perez', defaultContractedHours: 20, version: 4 })
        return HttpResponse.json(current)
      }),
    )
    const user = userEvent.setup()
    renderRoute('/employees/e1')
    await user.click(await screen.findByRole('button', { name: 'Edit' }))
    const dialog = screen.getByRole('dialog', { name: 'Edit employee' })
    const name = within(dialog).getByRole('textbox', { name: /Name/ })
    expect(name).toHaveValue('Ana Lopez')
    const hours = within(dialog).getByRole('textbox', { name: /Default contracted hours/ })
    expect(hours).toHaveValue('37.50')
    await user.clear(name)
    await user.type(name, 'Ana Perez')
    await user.clear(hours)
    await user.type(hours, '20')
    await user.click(within(dialog).getByRole('button', { name: 'Save changes' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Ana Perez' })).toBeInTheDocument()
    expect(ifMatch).toBe('3')
    expect(body).toEqual({ name: 'Ana Perez', email: 'ana@example.com', defaultContractedHours: 20 })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByText('20.00 h')).toBeInTheDocument()
  })

  it('on 412 reloads the employee, tells the user and retries with the new version', async () => {
    const ifMatches: (string | null)[] = []
    let gets = 0
    let current = makeEmployee()
    server.use(
      http.get(url('/employees/e1'), () => {
        gets++
        return HttpResponse.json(current)
      }),
      http.put(url('/employees/e1'), ({ request }) => {
        ifMatches.push(request.headers.get('If-Match'))
        if (ifMatches.length === 1) {
          current = makeEmployee({ name: 'Renamed elsewhere', version: 4 }) // someone else saved first
          return problem({ status: 412, title: 'Precondition Failed' }, 412)
        }
        current = makeEmployee({ name: 'Mine', version: 5 })
        return HttpResponse.json(current)
      }),
    )
    const user = userEvent.setup()
    renderRoute('/employees/e1', { wrappers: [QueryProvider] })
    await user.click(await screen.findByRole('button', { name: 'Edit' }))
    const dialog = screen.getByRole('dialog', { name: 'Edit employee' })
    const name = within(dialog).getByRole('textbox', { name: /Name/ })
    await user.clear(name)
    await user.type(name, 'Mine')
    await user.click(within(dialog).getByRole('button', { name: 'Save changes' }))

    expect(await screen.findByText(STALE_VERSION_MESSAGE)).toBeInTheDocument()
    await waitFor(() => expect(gets).toBe(2))
    expect(screen.getByRole('dialog', { name: 'Edit employee' })).toBeInTheDocument()
    expect(within(dialog).queryByRole('alert')).not.toBeInTheDocument()

    await user.click(within(dialog).getByRole('button', { name: 'Save changes' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Mine' })).toBeInTheDocument()
    expect(ifMatches).toEqual(['3', '4'])
  })

  it('maps 409 EMPLOYEE_EMAIL_TAKEN onto the email field', async () => {
    server.use(
      http.get(url('/employees/e1'), () => HttpResponse.json(makeEmployee())),
      http.put(url('/employees/e1'), () =>
        problem({ status: 409, title: 'Conflict', code: 'EMPLOYEE_EMAIL_TAKEN', email: 'bruno@example.com' }, 409),
      ),
    )
    const user = userEvent.setup()
    renderRoute('/employees/e1')
    await user.click(await screen.findByRole('button', { name: 'Edit' }))
    const dialog = screen.getByRole('dialog', { name: 'Edit employee' })
    const email = within(dialog).getByRole('textbox', { name: /Email/ })
    await user.clear(email)
    await user.type(email, 'bruno@example.com')
    await user.click(within(dialog).getByRole('button', { name: 'Save changes' }))
    expect(await within(dialog).findByText('Another employee already uses the email bruno@example.com.')).toBeInTheDocument()
    expect(email).toBeInvalid()
  })
})

describe('delete employee', () => {
  const setup = async () => {
    const user = userEvent.setup()
    server.use(http.get(url('/employees/e1'), () => HttpResponse.json(makeEmployee())))
    renderRoute('/employees/e1')
    await user.click(await screen.findByRole('button', { name: 'Delete' }))
    return { user, dialog: await screen.findByRole('alertdialog', { name: 'Delete employee?' }) }
  }

  it('does nothing when the confirmation is cancelled', async () => {
    const del = vi.fn()
    server.use(http.delete(url('/employees/e1'), () => del()))
    const { user, dialog } = await setup()
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(del).not.toHaveBeenCalled()
  })

  it('deletes with If-Match after confirming and returns to the list', async () => {
    let ifMatch: string | null = null
    server.use(
      http.delete(url('/employees/e1'), ({ request }) => {
        ifMatch = request.headers.get('If-Match')
        return new HttpResponse(null, { status: 204 })
      }),
      http.get(url('/employees'), () => HttpResponse.json(pageOf([]))),
    )
    const { user, dialog } = await setup()
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }))
    expect(await screen.findByText('No employees yet')).toBeInTheDocument()
    expect(ifMatch).toBe('3')
    expect(screen.getByRole('status')).toHaveTextContent('Employee "Ana Lopez" deleted.')
  })

  it.each([
    ['EMPLOYEE_HAS_ASSIGNMENTS', 'This employee has weekly assignments and cannot be deleted.'],
    ['EMPLOYEE_HAS_BALANCE_MOVEMENTS', 'This employee has balance movements and cannot be deleted.'],
  ])('explains the 409 %s and stays on the page', async (code, message) => {
    server.use(http.delete(url('/employees/e1'), () => problem({ status: 409, title: 'Conflict', code }, 409)))
    const { user, dialog } = await setup()
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(message)
    expect(screen.getByRole('heading', { level: 1, name: 'Ana Lopez' })).toBeInTheDocument()
  })
})
