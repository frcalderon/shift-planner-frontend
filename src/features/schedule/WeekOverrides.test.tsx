import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { routes } from '../../app/routes'
import { config } from '../../config'
import { composeWrappers, withAuth, withConfirm, withQuery, withToasts } from '../../test/render'
import { server } from '../../test/server'
import { FakeWeekDb } from '../planner/test/fakeWeekDb'
import { ANA, BEN, makeShift } from '../planner/test/fixtures'
import { overviewHandlers, problem } from '../planner/test/overviewHandlers'
import { scheduleHandlers, type ScheduleRequestLog } from '../planner/test/scheduleHandlers'

vi.mock('../../auth/keycloak', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../auth/keycloak')>()),
  getAccessToken: async () => 'test-token',
}))

const PATH = '/stores/s1/weeks/2026/50'

function setup(configure: (db: FakeWeekDb) => void = () => {}, extra: Parameters<typeof server.use> = []) {
  const db = new FakeWeekDb()
  configure(db)
  const log: ScheduleRequestLog[] = []
  server.use(...extra, ...scheduleHandlers(db, log), ...overviewHandlers(db))
  const router = createMemoryRouter(routes, { initialEntries: [PATH] })
  const Wrapper = composeWrappers([withAuth(), withToasts, withConfirm, withQuery()])
  render(
    <Wrapper>
      <RouterProvider router={router} />
    </Wrapper>,
  )
  return { db, log, user: userEvent.setup() }
}

const customize = () => screen.findByRole('button', { name: "Customize this week's hours" })
const dialog = () => screen.findByRole('dialog', { name: "Customize this week's hours" })
const day = (name: string, container: HTMLElement) => within(within(container).getByRole('group', { name }))

describe('week opening-hours overrides in the planner', () => {
  it('shows the default badge and no revert button when the week has no override', async () => {
    setup()
    expect(await screen.findByText('Default hours')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Revert to default hours' })).not.toBeInTheDocument()
  })

  it('customizes the week: prefilled editor, PUT with 7 days, refreshed grid and badge', async () => {
    const { user, log, db } = setup()
    await user.click(await customize())

    const editor = await dialog()
    expect(day('Monday', editor).getByLabelText('Opens')).toHaveValue('09:00')
    expect(day('Saturday', editor).getByLabelText('Closes')).toHaveValue('14:30')
    expect(day('Sunday', editor).getByRole('checkbox', { name: 'Closed' })).toBeChecked()

    await user.click(day('Wednesday', editor).getByRole('checkbox', { name: 'Closed' }))
    await user.click(within(editor).getByRole('button', { name: 'Save hours' }))

    expect(await screen.findByText('Custom hours (this week)')).toBeInTheDocument()
    expect(screen.queryByRole('dialog', { name: "Customize this week's hours" })).not.toBeInTheDocument()
    expect(log).toHaveLength(1)
    expect(log[0].method).toBe('PUT')
    expect(log[0].path).toMatch(/\/stores\/s1\/schedules\/2026\/50$/)
    expect(log[0].body?.days).toHaveLength(7)
    expect(log[0].body?.days[2]).toEqual({ dayOfWeek: 3, closed: true, opensAt: null, closesAt: null })
    expect(log[0].body?.days[0]).toEqual({ dayOfWeek: 1, closed: false, opensAt: '09:00', closesAt: '21:00' })
    // The overview was refetched: Wednesday is closed in the grid.
    await waitFor(() => expect(screen.getByRole('group', { name: 'Wednesday' })).toHaveAttribute('aria-disabled', 'true'))
    expect(db.overviewRequests.length).toBeGreaterThanOrEqual(2)
    expect(screen.getByRole('button', { name: 'Revert to default hours' })).toBeEnabled()
  })

  it('shows a server row error on a closed day and keeps the dialog open', async () => {
    const { user } = setup(
      () => {},
      [
        http.put(`${config.apiBaseUrl}/stores/s1/schedules/2026/50`, () =>
          problem(
            { title: 'Bad Request', status: 400, errors: [{ field: 'days[6].opensAt', code: 'InvalidTimeRange', message: 'x' }] },
            400,
          ),
        ),
      ],
    )
    await user.click(await customize())
    const editor = await dialog()
    await user.click(within(editor).getByRole('button', { name: 'Save hours' }))

    const sunday = within(editor).getByRole('group', { name: 'Sunday' })
    expect(await within(sunday).findByRole('alert')).toHaveTextContent('The closing time must be after the opening time.')
    expect(sunday).toHaveAccessibleDescription('The closing time must be after the opening time.')
    expect(screen.getByRole('dialog', { name: "Customize this week's hours" })).toBeInTheDocument()
  })

  describe('409 SCHEDULE_CONFLICTS_WITH_SHIFTS', () => {
    const conflict = (shiftIds: string[]) => problem({ title: 'Conflict', status: 409, code: 'SCHEDULE_CONFLICTS_WITH_SHIFTS', shiftIds }, 409)
    const shiftLookups = (known: Record<string, unknown>) =>
      http.get(`${config.apiBaseUrl}/shifts/:id`, ({ params }) => {
        const shift = known[String(params.id)]
        return shift ? HttpResponse.json(shift) : problem({ title: 'Not Found', status: 404 }, 404)
      })
    const conflictsDialog = () => screen.findByRole('dialog', { name: 'Shifts outside the new opening hours' })

    it('lists the shifts with their employee and keeps the editor open with the user values', async () => {
      const { user, db } = setup(
        () => {},
        [
          http.put(`${config.apiBaseUrl}/stores/s1/schedules/2026/50`, () => conflict(['sh3', 'sh2', 'sh1', 'sh3'])),
          shiftLookups({
            sh1: makeShift({ id: 'sh1', assignmentId: ANA, dayOfWeek: 1, startTime: '09:00', endTime: '13:00' }),
            sh2: makeShift({ id: 'sh2', assignmentId: ANA, dayOfWeek: 1, startTime: '15:00', endTime: '19:00' }),
            sh3: makeShift({ id: 'sh3', assignmentId: BEN, dayOfWeek: 2, startTime: '10:00', endTime: '14:00' }),
          }),
        ],
      )
      await user.click(await customize())
      const editor = await dialog()
      await user.click(day('Monday', editor).getByRole('checkbox', { name: 'Closed' }))
      await user.click(day('Tuesday', editor).getByRole('checkbox', { name: 'Closed' }))
      await user.click(within(editor).getByRole('button', { name: 'Save hours' }))

      const conflicts = await conflictsDialog()
      expect(conflicts).toHaveAccessibleDescription(/The hours were not saved: these 3 shifts/)
      await waitFor(() => expect(within(conflicts).getAllByRole('listitem')).toHaveLength(3))
      expect(within(conflicts).getAllByRole('listitem').map((item) => item.textContent)).toEqual([
        'Ana Lopez, Monday 09:00–13:00',
        'Ana Lopez, Monday 15:00–19:00',
        'Ben Ortiz, Tuesday 10:00–14:00',
      ])
      expect(within(conflicts).getByRole('link', { name: 'Open this week in the planner' })).toHaveAttribute(
        'href',
        '/stores/s1/weeks/2026/50',
      )

      await user.click(within(conflicts).getByRole('button', { name: 'Understood' }))
      expect(screen.queryByRole('dialog', { name: 'Shifts outside the new opening hours' })).not.toBeInTheDocument()
      // The editor is still open with the unsaved values.
      expect(day('Monday', screen.getByRole('dialog', { name: "Customize this week's hours" })).getByRole('checkbox', { name: 'Closed' })).toBeChecked()
      expect(screen.getByText('Default hours')).toBeInTheDocument()
      expect(db.overviewRequests).toHaveLength(2)
    })

    it('falls back to the short id when a shift cannot be read', async () => {
      const { user } = setup(
        () => {},
        [
          http.put(`${config.apiBaseUrl}/stores/s1/schedules/2026/50`, () => conflict(['0198f2f3-8e4a', 'sh1'])),
          shiftLookups({ sh1: makeShift({ id: 'sh1', assignmentId: ANA, dayOfWeek: 1, startTime: '09:00', endTime: '13:00' }) }),
        ],
      )
      await user.click(await customize())
      const editor = await dialog()
      await user.click(day('Monday', editor).getByRole('checkbox', { name: 'Closed' }))
      await user.click(within(editor).getByRole('button', { name: 'Save hours' }))

      const conflicts = await conflictsDialog()
      expect(await within(conflicts).findByText('Shift 0198f2f3 (details unavailable)')).toBeInTheDocument()
      expect(within(conflicts).getAllByRole('listitem').map((item) => item.textContent)).toEqual([
        'Ana Lopez, Monday 09:00–13:00',
        'Shift 0198f2f3 (details unavailable)',
      ])
    })

    it('shows the generic message, not an empty list, when the 409 names no shift', async () => {
      const { user } = setup(
        () => {},
        [http.put(`${config.apiBaseUrl}/stores/s1/schedules/2026/50`, () => conflict([]))],
      )
      await user.click(await customize())
      const editor = await dialog()
      await user.click(within(editor).getByRole('button', { name: 'Save hours' }))
      expect(await within(editor).findByText('The new opening hours conflict with shifts already planned that week.')).toBeInTheDocument()
      expect(screen.queryByRole('dialog', { name: 'Shifts outside the new opening hours' })).not.toBeInTheDocument()
    })

    it('shows the WEEK_CLOSED message instead of the list when the week got closed', async () => {
      const { user } = setup(
        () => {},
        [http.put(`${config.apiBaseUrl}/stores/s1/schedules/2026/50`, () => problem({ title: 'Conflict', status: 409, code: 'WEEK_CLOSED' }, 409))],
      )
      await user.click(await customize())
      await user.click(within(await dialog()).getByRole('button', { name: 'Save hours' }))
      expect(await screen.findByText('This week is closed and can no longer be changed.')).toBeInTheDocument()
      expect(screen.queryByRole('dialog', { name: 'Shifts outside the new opening hours' })).not.toBeInTheDocument()
    })

    it('lists the shifts that block reverting to the default hours', async () => {
      const { user } = setup(
        (db) => db.setOverride('s1', 2026, 50, db.defaultDays),
        [
          http.delete(`${config.apiBaseUrl}/stores/s1/schedules/2026/50`, () => conflict(['sh3'])),
          shiftLookups({ sh3: makeShift({ id: 'sh3', assignmentId: BEN, dayOfWeek: 2, startTime: '10:00', endTime: '14:00' }) }),
        ],
      )
      await user.click(await screen.findByRole('button', { name: 'Revert to default hours' }))
      await user.click(within(await screen.findByRole('alertdialog', { name: 'Revert to default hours?' })).getByRole('button', { name: 'Revert' }))

      const conflicts = await conflictsDialog()
      expect(await within(conflicts).findByText('Ben Ortiz, Tuesday 10:00–14:00')).toBeInTheDocument()
      expect(conflicts).toHaveAccessibleDescription(/not reverted: with the default hours this shift/)
      await user.click(within(conflicts).getByRole('button', { name: 'Understood' }))
      expect(screen.getByText('Custom hours (this week)')).toBeInTheDocument()
    })

    it('shows the WEEK_CLOSED message when reverting a week that got closed', async () => {
      const { user } = setup(
        (db) => db.setOverride('s1', 2026, 50, db.defaultDays),
        [http.delete(`${config.apiBaseUrl}/stores/s1/schedules/2026/50`, () => problem({ title: 'Conflict', status: 409, code: 'WEEK_CLOSED' }, 409))],
      )
      await user.click(await screen.findByRole('button', { name: 'Revert to default hours' }))
      await user.click(within(await screen.findByRole('alertdialog', { name: 'Revert to default hours?' })).getByRole('button', { name: 'Revert' }))
      expect(await screen.findByText('This week is closed and can no longer be changed.')).toBeInTheDocument()
      expect(screen.queryByRole('dialog', { name: 'Shifts outside the new opening hours' })).not.toBeInTheDocument()
    })
  })

  it('reverts to the default hours after confirming', async () => {
    const { user, log } = setup((db) => db.setOverride('s1', 2026, 50, [
      { dayOfWeek: 1, closed: false, opensAt: '08:00', closesAt: '12:00' },
      ...[2, 3, 4, 5, 6, 7].map((dayOfWeek) => ({ dayOfWeek, closed: true, opensAt: null, closesAt: null })),
    ]))
    expect(await screen.findByText('Custom hours (this week)')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Revert to default hours' }))
    const confirm = await screen.findByRole('alertdialog', { name: 'Revert to default hours?' })
    expect(log).toHaveLength(0)
    await user.click(within(confirm).getByRole('button', { name: 'Revert' }))

    expect(await screen.findByText('Default hours')).toBeInTheDocument()
    expect(log.map((entry) => entry.method)).toEqual(['DELETE'])
    expect(log[0].path).toMatch(/\/stores\/s1\/schedules\/2026\/50$/)
    expect(screen.queryByRole('button', { name: 'Revert to default hours' })).not.toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Tuesday' })).not.toHaveAttribute('aria-disabled', 'true')
  })

  it('does not delete when the confirmation is cancelled', async () => {
    const { user, log } = setup((db) => db.setOverride('s1', 2026, 50, db.defaultDays))
    await user.click(await screen.findByRole('button', { name: 'Revert to default hours' }))
    const confirm = await screen.findByRole('alertdialog', { name: 'Revert to default hours?' })
    await user.click(within(confirm).getByRole('button', { name: 'Cancel' }))
    expect(log).toHaveLength(0)
    expect(screen.getByText('Custom hours (this week)')).toBeInTheDocument()
  })

  it('disables customizing and reverting when the week is closed', async () => {
    setup((db) => {
      db.setWeekClosed('s1', 2026, 50)
      db.setOverride('s1', 2026, 50, db.defaultDays)
    })
    expect(await customize()).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Revert to default hours' })).toBeDisabled()
  })
})
