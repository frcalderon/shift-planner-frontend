import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import type { BalanceMovement, Employee } from '../../api/types'
import { routes } from '../../app/routes'
import { config } from '../../config'
import { renderWithProviders } from '../../test/render'
import { server } from '../../test/server'

vi.mock('../../auth/keycloak', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../auth/keycloak')>()),
  getAccessToken: async () => 'test-token',
}))

const url = (path: string) => `${config.apiBaseUrl}${path}`
const problem = (body: object, status: number) =>
  HttpResponse.json(body, { status, headers: { 'Content-Type': 'application/problem+json' } })

const employee: Employee = {
  id: 'e1',
  name: 'Ana Lopez',
  email: 'ana@example.com',
  defaultContractedHours: 37.5,
  currentBalance: 1,
  version: 3,
  createdAt: '2026-01-01T00:00:00Z',
  createdBy: 'system',
  updatedAt: '2026-01-01T00:00:00Z',
  updatedBy: 'system',
}

const movement = (overrides: Partial<BalanceMovement> = {}): BalanceMovement => ({
  id: 'm1',
  employeeId: 'e1',
  hours: 2.5,
  type: 'MANUAL_ADJUSTMENT',
  reason: 'Hours outside the plan',
  year: null,
  weekNumber: null,
  storeId: null,
  createdAt: '2026-10-22T09:15:30Z',
  createdBy: 'admin',
  ...overrides,
})

const pageOf = (content: BalanceMovement[], number = 0, totalPages = 1) => ({
  content,
  page: { number, size: 20, totalElements: content.length, totalPages },
})

function renderDetail(search = '') {
  const router = createMemoryRouter(routes, { initialEntries: [`/employees/e1${search}`] })
  renderWithProviders(<RouterProvider router={router} />)
  return router
}

function useEmployee(current: () => Employee = () => employee) {
  server.use(http.get(url('/employees/e1'), () => HttpResponse.json(current())))
}

describe('movements table', () => {
  it('lists movements with date in Europe/Madrid, signed hours, reason and author', async () => {
    useEmployee()
    server.use(
      http.get(url('/employees/e1/balance/movements'), () =>
        HttpResponse.json(
          pageOf([
            movement(),
            movement({ id: 'm2', hours: -1.25, reason: 'Left early', createdAt: '2026-01-15T09:15:30Z', createdBy: 'manager' }),
          ]),
        ),
      ),
    )
    renderDetail()
    const first = await screen.findByRole('row', { name: /Hours outside the plan/ })
    expect(within(first).getByText('22/10/2026, 11:15')).toBeInTheDocument()
    expect(within(first).getByText('Manual adjustment')).toBeInTheDocument()
    expect(within(first).getByText('+2.50 h')).toBeInTheDocument()
    expect(within(first).getByText('admin')).toBeInTheDocument()
    const second = screen.getByRole('row', { name: /Left early/ })
    expect(within(second).getByText('−1.25 h')).toBeInTheDocument()
    expect(within(second).getByText('15/01/2026, 10:15')).toBeInTheDocument()
  })

  it('shows an empty state', async () => {
    useEmployee()
    server.use(http.get(url('/employees/e1/balance/movements'), () => HttpResponse.json(pageOf([]))))
    renderDetail()
    expect(await screen.findByText('No movements')).toBeInTheDocument()
  })

  it('paginates with 0-based requests and 1-based URL', async () => {
    useEmployee()
    const pages: (string | null)[] = []
    server.use(
      http.get(url('/employees/e1/balance/movements'), ({ request }) => {
        const page = new URL(request.url).searchParams.get('page')
        pages.push(page)
        return HttpResponse.json(
          page === '1'
            ? pageOf([movement({ id: 'm21', reason: 'Second page row' })], 1, 2)
            : pageOf([movement({ reason: 'First page row' })], 0, 2),
        )
      }),
    )
    const user = userEvent.setup()
    const router = renderDetail()
    expect(await screen.findByText('First page row')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Next' }))
    expect(await screen.findByText('Second page row')).toBeInTheDocument()
    expect(pages).toEqual(['0', '1'])
    expect(router.state.location.search).toBe('?page=2')
  })

  it('links week closures to the store week', async () => {
    useEmployee()
    server.use(
      http.get(url('/employees/e1/balance/movements'), () =>
        HttpResponse.json(
          pageOf([
            movement({
              id: 'm3',
              type: 'WEEK_CLOSURE',
              hours: -0.5,
              reason: 'Week closed',
              year: 2026,
              weekNumber: 10,
              storeId: 's9',
            }),
          ]),
        ),
      ),
    )
    renderDetail()
    const row = await screen.findByRole('row', { name: /Week closed/ })
    expect(within(row).getByText('Week closure')).toBeInTheDocument()
    expect(within(row).getByRole('link', { name: 'Week 10, 2026' })).toHaveAttribute('href', '/stores/s9/weeks/2026/10')
  })

  it('reads the filters from the URL and sends them', async () => {
    useEmployee()
    const seen: URLSearchParams[] = []
    server.use(
      http.get(url('/employees/e1/balance/movements'), ({ request }) => {
        seen.push(new URL(request.url).searchParams)
        return HttpResponse.json(pageOf([movement()]))
      }),
    )
    renderDetail('?type=WEEK_CLOSURE&from=2026-10-01&to=2026-10-31&page=1')
    await screen.findByRole('row', { name: /Hours outside the plan/ })
    expect(screen.getByLabelText('Type')).toHaveValue('WEEK_CLOSURE')
    expect(screen.getByLabelText('From')).toHaveValue('2026-10-01')
    expect(screen.getByLabelText('To')).toHaveValue('2026-10-31')
    expect(seen[0].get('type')).toBe('WEEK_CLOSURE')
    expect(seen[0].get('from')).toBe('2026-10-01')
    expect(seen[0].get('to')).toBe('2026-10-31')
  })

  it('updates the URL and the request when filters change, and goes back to the first page', async () => {
    useEmployee()
    const seen: URLSearchParams[] = []
    server.use(
      http.get(url('/employees/e1/balance/movements'), ({ request }) => {
        seen.push(new URL(request.url).searchParams)
        return HttpResponse.json(pageOf([movement()], 2, 5))
      }),
    )
    const user = userEvent.setup()
    const router = renderDetail('?page=3')
    await screen.findByRole('row', { name: /Hours outside the plan/ })

    await user.selectOptions(screen.getByLabelText('Type'), 'MANUAL_ADJUSTMENT')
    await waitFor(() => expect(router.state.location.search).toBe('?type=MANUAL_ADJUSTMENT'))
    await user.type(screen.getByLabelText('From'), '2026-10-01')
    await waitFor(() => expect(router.state.location.search).toBe('?type=MANUAL_ADJUSTMENT&from=2026-10-01'))
    await waitFor(() => {
      const last = seen[seen.length - 1]
      expect(last.get('type')).toBe('MANUAL_ADJUSTMENT')
      expect(last.get('from')).toBe('2026-10-01')
      expect(last.get('page')).toBe('0')
    })
  })

  it('blocks from after to without calling the API', async () => {
    useEmployee()
    let calls = 0
    server.use(
      http.get(url('/employees/e1/balance/movements'), () => {
        calls++
        return HttpResponse.json(pageOf([movement()]))
      }),
    )
    renderDetail('?from=2026-10-02&to=2026-10-01')
    expect(await screen.findByText('"From" must be on or before "To".')).toBeInTheDocument()
    expect(screen.getByLabelText('To')).toHaveAttribute('aria-invalid', 'true')
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    expect(calls).toBe(0)
  })

  it('shows a backend 400', async () => {
    useEmployee()
    server.use(
      http.get(url('/employees/e1/balance/movements'), () =>
        problem({ status: 400, title: 'Bad Request', code: 'INVALID_DATE_RANGE' }, 400),
      ),
    )
    renderDetail()
    expect(await screen.findByRole('button', { name: 'Try again' })).toBeInTheDocument()
  })
})

describe('adjust balance', () => {
  async function openDialog(user: ReturnType<typeof userEvent.setup>) {
    await user.click(await screen.findByRole('button', { name: 'Adjust balance' }))
    return screen.getByRole('dialog', { name: 'Adjust balance' })
  }

  it('posts the adjustment, updates the balance and the list without reloading', async () => {
    let balance = 1
    let list = [movement({ id: 'old', hours: 1, reason: 'Old one' })]
    let body: unknown
    useEmployee(() => ({ ...employee, currentBalance: balance }))
    server.use(
      http.get(url('/employees/e1/balance/movements'), () => HttpResponse.json(pageOf(list))),
      http.post(url('/employees/e1/balance/adjustments'), async ({ request }) => {
        body = await request.json()
        const created = movement({ id: 'new', hours: 2.5, reason: 'Extra hours' })
        list = [created, ...list]
        balance = 3.5
        return HttpResponse.json({ movement: created, currentBalance: 3.5 }, { status: 201 })
      }),
    )
    const user = userEvent.setup()
    renderDetail()
    expect(await screen.findByText('Old one')).toBeInTheDocument()
    expect(screen.getByText('+1.00 h', { selector: 'dd *' })).toBeInTheDocument()
    const dialog = await openDialog(user)
    await user.type(within(dialog).getByRole('textbox', { name: /Hours/ }), '+2,50')
    await user.type(within(dialog).getByRole('textbox', { name: /Reason/ }), '  Extra hours ')
    await user.click(within(dialog).getByRole('button', { name: 'Apply adjustment' }))

    expect(await screen.findByText('Balance adjusted by +2.50 h.')).toBeInTheDocument()
    expect(body).toEqual({ hours: 2.5, reason: 'Extra hours' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(await screen.findByRole('row', { name: /Extra hours/ })).toBeInTheDocument()
    expect(screen.getByText('+3.50 h')).toBeInTheDocument()
  })

  it('validates on the client and does not post', async () => {
    useEmployee()
    let posts = 0
    server.use(
      http.get(url('/employees/e1/balance/movements'), () => HttpResponse.json(pageOf([]))),
      http.post(url('/employees/e1/balance/adjustments'), () => {
        posts++
        return HttpResponse.json({})
      }),
    )
    const user = userEvent.setup()
    renderDetail()
    const dialog = await openDialog(user)
    await user.click(within(dialog).getByRole('button', { name: 'Apply adjustment' }))
    expect(within(dialog).getByText('Hours are required.')).toBeInTheDocument()
    expect(within(dialog).getByText('Reason is required.')).toBeInTheDocument()
    await user.type(within(dialog).getByRole('textbox', { name: /Hours/ }), '0')
    await user.type(within(dialog).getByRole('textbox', { name: /Reason/ }), 'x')
    await user.click(within(dialog).getByRole('button', { name: 'Apply adjustment' }))
    expect(within(dialog).getByText('Hours cannot be zero.')).toBeInTheDocument()
    expect(posts).toBe(0)
  })

  it('shows server field errors next to the inputs', async () => {
    useEmployee()
    server.use(
      http.get(url('/employees/e1/balance/movements'), () => HttpResponse.json(pageOf([]))),
      http.post(url('/employees/e1/balance/adjustments'), () =>
        problem(
          {
            status: 400,
            title: 'Bad Request',
            errors: [
              { field: 'hours', code: 'MAX_DECIMALS', message: 'too many decimals' },
              { field: 'reason', code: 'NOT_BLANK', message: 'blank' },
            ],
          },
          400,
        ),
      ),
    )
    const user = userEvent.setup()
    renderDetail()
    const dialog = await openDialog(user)
    await user.type(within(dialog).getByRole('textbox', { name: /Hours/ }), '1')
    await user.type(within(dialog).getByRole('textbox', { name: /Reason/ }), 'Why')
    await user.click(within(dialog).getByRole('button', { name: 'Apply adjustment' }))
    await waitFor(() => expect(within(dialog).getByRole('textbox', { name: /Hours/ })).toHaveAttribute('aria-invalid', 'true'))
    expect(within(dialog).getByRole('textbox', { name: /Reason/ })).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByRole('dialog', { name: 'Adjust balance' })).toBeInTheDocument()
  })
})
