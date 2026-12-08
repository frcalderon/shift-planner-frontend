import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse, type RequestHandler } from 'msw'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { LAST_STORE_KEY } from '../../app/lastStore'
import { routes } from '../../app/routes'
import { config } from '../../config'
import { formatWeekLabel, currentIsoWeek } from '../../domain/isoWeek'
import { composeWrappers, withAuth, withConfirm, withQuery, withToasts } from '../../test/render'
import { server } from '../../test/server'
import { FakeWeekDb } from './test/fakeWeekDb'
import { CLOSED_ALL_WEEK_DAYS, makeStore } from './test/fixtures'
import { overviewHandlers, problem } from './test/overviewHandlers'

// The shared `api` asks Keycloak for a token: answer with a fake one.
vi.mock('../../auth/keycloak', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../auth/keycloak')>()),
  getAccessToken: async () => 'test-token',
}))

const heading = (name: string | RegExp) => screen.findByRole('heading', { name, level: 1 })

// Handlers a test registers with `override()` win over the fake backend of the next `setup()` (MSW uses the first match).
let overrides: RequestHandler[] = []
const override = (...handlers: RequestHandler[]) => void overrides.push(...handlers)

function setup(path: string, db = new FakeWeekDb([makeStore(), makeStore({ id: 's2', name: 'Uptown' })])) {
  server.use(...overrides, ...overviewHandlers(db))
  overrides = []
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  const Wrapper = composeWrappers([withAuth(), withToasts, withConfirm, withQuery()])
  render(
    <Wrapper>
      <RouterProvider router={router} />
    </Wrapper>,
  )
  return { router, db, path: () => router.state.location.pathname }
}

describe('week planner page', () => {
  it('loads the week overview and renders the header, employees and shifts', async () => {
    const { db } = setup('/stores/s1/weeks/2026/50')
    expect(screen.getAllByText('Loading week…').length).toBeGreaterThan(0)
    expect(await heading('2026-W50 · 7–13 Dec 2026')).toBeInTheDocument()

    const employees = await screen.findByRole('region', { name: 'Assigned employees' })
    expect(within(employees).getByRole('button', { name: 'Ana Lopez' })).toHaveAttribute('aria-pressed', 'true')
    expect(within(employees).getByRole('button', { name: 'Ben Ortiz' })).toHaveAttribute('aria-pressed', 'false')

    // One block per shift, on its own day, with the employee's name.
    const monday = screen.getByRole('group', { name: 'Monday' })
    expect(within(monday).getAllByText('Ana Lopez')).toHaveLength(2)
    expect(within(monday).getByText(/09:00 – 13:00/)).toBeInTheDocument()
    expect(within(monday).getByText(/15:00 – 19:00/)).toBeInTheDocument()
    expect(within(screen.getByRole('group', { name: 'Tuesday' })).getByText('Ben Ortiz')).toBeInTheDocument()

    // Editable (shift edits are tested in shifts/EditableWeekGrid.test.tsx); Sunday (closed) is disabled.
    expect(within(monday).getAllByRole('button', { name: 'Delete shift for Ana Lopez' })).toHaveLength(2)
    expect(screen.getByRole('group', { name: 'Sunday' })).toHaveAttribute('aria-disabled', 'true')
    expect(db.overviewRequests).toEqual(['s1/2026/50'])
  })

  it('selects the active employee', async () => {
    const user = userEvent.setup()
    setup('/stores/s1/weeks/2026/50')
    const ben = await screen.findByRole('button', { name: 'Ben Ortiz' })
    await user.click(ben)
    expect(ben).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Ana Lopez' })).toHaveAttribute('aria-pressed', 'false')
  })

  it('remembers the store once its week loads', async () => {
    setup('/stores/s2/weeks/2026/50')
    await heading(/2026-W50/)
    await waitFor(() => expect(localStorage.getItem(LAST_STORE_KEY)).toBe('s2'))
  })

  describe('weekly stats', () => {
    it('shows planned vs contracted with a signed difference per employee', async () => {
      setup('/stores/s1/weeks/2026/50')
      const employees = await screen.findByRole('region', { name: 'Assigned employees' })
      const [ana, ben] = within(employees).getAllByTestId('assignment-stats')
      expect(ana).toHaveTextContent('8.00 h / 40.00 h → −32.00 h · 1 day worked · 6 days off')
      expect(ben).toHaveTextContent('4.00 h / 40.00 h → −36.00 h · 1 day worked · 6 days off')
    })

    it('shows the planned hours of each day in the column header', async () => {
      setup('/stores/s1/weeks/2026/50')
      await screen.findByRole('group', { name: 'Monday' })
      const header = (name: string) => screen.getByText(name, { selector: 'div' })
      expect(header('Monday')).toHaveTextContent('Planned: 8.00 h')
      expect(header('Tuesday')).toHaveTextContent('Planned: 4.00 h')
      expect(header('Sunday')).toHaveTextContent('Planned: 0.00 h')
    })

    it('renders an accessible summary table with the store totals', async () => {
      setup('/stores/s1/weeks/2026/50')
      const table = await screen.findByRole('table', { name: 'Weekly hours summary' })
      expect(within(table).getAllByRole('columnheader').map((h) => h.textContent)).toEqual([
        'Employee', 'Planned', 'Contracted', 'Difference', 'Days worked', 'Days off',
      ])
      const cells = (name: string) =>
        within(within(table).getByRole('row', { name: new RegExp(name) }))
          .getAllByRole('cell')
          .map((c) => c.textContent)
      expect(cells('Ana Lopez')).toEqual(['8.00 h', '40.00 h', '−32.00 h', '1', '6'])
      expect(cells('Ben Ortiz')).toEqual(['4.00 h', '40.00 h', '−36.00 h', '1', '6'])
      expect(cells('Store total').slice(0, 3)).toEqual(['12.00 h', '80.00 h', '−68.00 h'])
    })

    it('does not render the summary without assignments', async () => {
      const db = new FakeWeekDb()
      db.setWeek('s1', 2026, 50, { assignments: [] })
      setup('/stores/s1/weeks/2026/50', db)
      await screen.findByText('No employees assigned to this week')
      expect(screen.queryByRole('table')).not.toBeInTheDocument()
    })
  })

  describe('week navigation', () => {
    it('updates the URL and the data with previous, next and back/forward', async () => {
      const user = userEvent.setup()
      const { router, db, path } = setup('/stores/s1/weeks/2026/50')
      await heading('2026-W50 · 7–13 Dec 2026')

      await user.click(screen.getByRole('button', { name: 'Next week' }))
      expect(await heading('2026-W51 · 14–20 Dec 2026')).toBeInTheDocument()
      expect(path()).toBe('/stores/s1/weeks/2026/51')
      await screen.findByRole('group', { name: 'Monday' })

      await user.click(screen.getByRole('button', { name: 'Previous week' }))
      await user.click(screen.getByRole('button', { name: 'Previous week' }))
      expect(await heading('2026-W49 · 30 Nov–6 Dec 2026')).toBeInTheDocument()
      expect(path()).toBe('/stores/s1/weeks/2026/49')

      await router.navigate(-1)
      expect(await heading('2026-W50 · 7–13 Dec 2026')).toBeInTheDocument()
      expect(path()).toBe('/stores/s1/weeks/2026/50')
      await router.navigate(1)
      expect(await heading(/2026-W49/)).toBeInTheDocument()
      expect(new Set(db.overviewRequests)).toEqual(new Set(['s1/2026/50', 's1/2026/51', 's1/2026/49']))
    })

    it('shows a skeleton, not the previous week, while the next week loads', async () => {
      const user = userEvent.setup()
      const db = new FakeWeekDb()
      override(
        http.get(`${config.apiBaseUrl}/stores/s1/weeks/2026/51`, async () => {
          await new Promise((resolve) => setTimeout(resolve, 50))
          return HttpResponse.json(db.overview('s1', 2026, 51))
        }),
      )
      setup('/stores/s1/weeks/2026/50', db)
      await screen.findByRole('group', { name: 'Monday' })
      await user.click(screen.getByRole('button', { name: 'Next week' }))
      expect(screen.getAllByText('Loading week…').length).toBeGreaterThan(0)
      expect(screen.queryByRole('group', { name: 'Monday' })).not.toBeInTheDocument()
      expect(await screen.findByRole('group', { name: 'Monday' })).toBeInTheDocument()
    })

    it('crosses the year boundary in both directions (2026 has 53 weeks)', async () => {
      const user = userEvent.setup()
      const { path } = setup('/stores/s1/weeks/2026/53')
      expect(await heading('2026-W53 · 28 Dec 2026–3 Jan 2027')).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Next week' }))
      expect(await heading(/2027-W01/)).toBeInTheDocument()
      expect(path()).toBe('/stores/s1/weeks/2027/1')
      await user.click(screen.getByRole('button', { name: 'Previous week' }))
      expect(await heading(/2026-W53/)).toBeInTheDocument()
    })

    it('disables the buttons at the ends of the supported range', async () => {
      setup('/stores/s1/weeks/1/1')
      await heading(/0001-W01/)
      expect(screen.getByRole('button', { name: 'Previous week' })).toBeDisabled()
      expect(screen.getByRole('button', { name: 'Next week' })).toBeEnabled()
    })

    it('goes to the current week', async () => {
      const user = userEvent.setup()
      const { path } = setup('/stores/s1/weeks/2026/10')
      await heading(/2026-W10/)
      const current = currentIsoWeek()
      await user.click(screen.getByRole('button', { name: 'Current week' }))
      expect(await heading(formatWeekLabel(current))).toBeInTheDocument()
      expect(path()).toBe(`/stores/s1/weeks/${current.year}/${current.week}`)
      expect(screen.getByRole('button', { name: 'Current week' })).toBeDisabled()
    })

    it('keeps the week when the store changes', async () => {
      const user = userEvent.setup()
      const { path, db } = setup('/stores/s1/weeks/2026/50')
      const select = await screen.findByRole('combobox', { name: 'Store' })
      await waitFor(() => expect(within(select).getByRole('option', { name: 'Uptown' })).toBeInTheDocument())
      expect(select).toHaveValue('s1')
      await user.selectOptions(select, 'Uptown')
      await waitFor(() => expect(path()).toBe('/stores/s2/weeks/2026/50'))
      await screen.findByRole('group', { name: 'Monday' })
      expect(db.overviewRequests).toContain('s2/2026/50')
    })
  })

  describe('invalid weeks', () => {
    it.each([
      ['abc/50'],
      ['2026/abc'],
      ['2026/0'],
      ['2026/54'],
      ['2025/53'], // 2025 has 52 weeks
      ['2026/053'],
      ['0/1'],
    ])('redirects /weeks/%s to the current week', async (suffix) => {
      const { path } = setup(`/stores/s1/weeks/${suffix}`)
      const current = currentIsoWeek()
      expect(await heading(formatWeekLabel(current))).toBeInTheDocument()
      expect(path()).toBe(`/stores/s1/weeks/${current.year}/${current.week}`)
    })

    it('replaces the invalid URL in the history', async () => {
      const { router } = setup('/stores/s1/weeks/2026/54')
      await heading(formatWeekLabel(currentIsoWeek()))
      expect(router.state.historyAction).toBe('REPLACE')
    })

    it('redirects when the server answers 400 InvalidIsoWeek', async () => {
      override(
        http.get(`${config.apiBaseUrl}/stores/s1/weeks/2026/10`, () =>
          problem({ title: 'Bad Request', status: 400, errors: [{ field: 'week', code: 'InvalidIsoWeek', message: 'x' }] }, 400),
        ),
      )
      const { path } = setup('/stores/s1/weeks/2026/10')
      const current = currentIsoWeek()
      expect(await heading(formatWeekLabel(current))).toBeInTheDocument()
      expect(path()).toBe(`/stores/s1/weeks/${current.year}/${current.week}`)
    })
  })

  describe('states', () => {
    it('shows the not-found state for an unknown store and forgets it', async () => {
      localStorage.setItem(LAST_STORE_KEY, 'gone')
      setup('/stores/gone/weeks/2026/50')
      expect(await screen.findByText('Store not found')).toBeInTheDocument()
      expect(screen.getByRole('link', { name: 'Back to stores' })).toHaveAttribute('href', '/stores')
      expect(localStorage.getItem(LAST_STORE_KEY)).toBeNull()
    })

    it('does not forget a different remembered store', async () => {
      localStorage.setItem(LAST_STORE_KEY, 's1')
      setup('/stores/gone/weeks/2026/50')
      await screen.findByText('Store not found')
      expect(localStorage.getItem(LAST_STORE_KEY)).toBe('s1')
    })

    it('treats a 400 that is not about the week (malformed store id) as not found', async () => {
      override(
        http.get(`${config.apiBaseUrl}/stores/not-a-uuid/weeks/2026/50`, () =>
          problem({ title: 'Bad Request', status: 400, errors: [{ field: 'storeId', code: 'InvalidFormat', message: 'x' }] }, 400),
        ),
      )
      setup('/stores/not-a-uuid/weeks/2026/50')
      expect(await screen.findByText('Store not found')).toBeInTheDocument()
    })

    it('shows the empty state when nobody is assigned', async () => {
      const db = new FakeWeekDb()
      db.setWeek('s1', 2026, 50, { assignments: [] })
      setup('/stores/s1/weeks/2026/50', db)
      expect(await screen.findByText('No employees assigned to this week')).toBeInTheDocument()
      // The call to action opens the assign dialog (#15).
      expect(screen.getByRole('button', { name: 'Assign employees' })).toBeEnabled()
      expect(screen.queryByRole('group', { name: 'Monday' })).not.toBeInTheDocument()
      expect(screen.queryByRole('region', { name: 'Assigned employees' })).not.toBeInTheDocument()
    })

    it('offers to set the default hours when the store is closed all week', async () => {
      const db = new FakeWeekDb()
      db.setWeek('s1', 2026, 50, { days: CLOSED_ALL_WEEK_DAYS })
      setup('/stores/s1/weeks/2026/50', db)
      expect(await screen.findByText('The store is closed all week')).toBeInTheDocument()
      expect(screen.getByRole('link', { name: 'Set opening hours' })).toHaveAttribute('href', '/stores/s1/hours')
      expect(screen.queryByRole('group', { name: 'Monday' })).not.toBeInTheDocument()
    })

    it('marks a closed week and keeps it read-only', async () => {
      const db = new FakeWeekDb()
      db.setWeek('s1', 2026, 50, { closed: true, assignments: db.fallback.assignments })
      setup('/stores/s1/weeks/2026/50', db)
      expect(await screen.findByText(/Week closed/)).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /Delete shift/ })).not.toBeInTheDocument()
    })

    it('shows an error with retry when the overview fails', async () => {
      const user = userEvent.setup()
      const db = new FakeWeekDb()
      let calls = 0
      override(
        http.get(`${config.apiBaseUrl}/stores/s1/weeks/2026/50`, () => {
          calls += 1
          return calls === 1
            ? problem({ title: 'Internal Server Error', status: 500 }, 500)
            : HttpResponse.json(db.overview('s1', 2026, 50))
        }),
      )
      setup('/stores/s1/weeks/2026/50', db)
      expect(await screen.findByRole('alert')).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Try again' }))
      expect(await screen.findByRole('group', { name: 'Monday' })).toBeInTheDocument()
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    })

    it('shows an error when the overview breaks the contract', async () => {
      const db = new FakeWeekDb()
      override(
        http.get(`${config.apiBaseUrl}/stores/s1/weeks/2026/50`, () =>
          HttpResponse.json({ ...db.overview('s1', 2026, 50), startDate: 'yesterday' }),
        ),
      )
      setup('/stores/s1/weeks/2026/50', db)
      expect(await screen.findByRole('alert')).toBeInTheDocument()
    })
  })
})
