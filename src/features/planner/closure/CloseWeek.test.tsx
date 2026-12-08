import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse, type RequestHandler } from 'msw'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { queryKeys } from '../../../api/queryKeys'
import { routes } from '../../../app/routes'
import { config } from '../../../config'
import {
  composeWrappers,
  createTestQueryClient,
  withAuth,
  withConfirm,
  withQuery,
  withToasts,
} from '../../../test/render'
import { server } from '../../../test/server'
import { FakeWeekDb } from '../test/fakeWeekDb'
import { defaultAssignments, makeAssignment, makeShift } from '../test/fixtures'
import { overviewHandlers, problem } from '../test/overviewHandlers'

vi.mock('../../../auth/keycloak', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../auth/keycloak')>()),
  getAccessToken: async () => 'test-token',
}))

// "Today" is Tuesday 2026-12-08 (2026-W50): W49 has ended, W50 and W51 have not.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-08T12:00:00'))
})
afterEach(() => vi.useRealTimers())

const ENDED = '/stores/s1/weeks/2026/49'
const CURRENT = '/stores/s1/weeks/2026/50'
const FUTURE = '/stores/s1/weeks/2026/51'

type CloseCall = { path: string; hasBody: boolean }

function setup(
  path: string,
  { roles = ['ADMIN'], configure = (_db: FakeWeekDb) => {}, extra = [] as RequestHandler[], client = createTestQueryClient() } = {},
) {
  const db = new FakeWeekDb()
  configure(db)
  const calls: CloseCall[] = []
  server.use(
    ...extra,
    http.post(`${config.apiBaseUrl}/stores/:storeId/weeks/:year/:week/close`, async ({ params, request }) => {
      calls.push({ path: new URL(request.url).pathname, hasBody: (await request.text()) !== '' })
      const [storeId, year, week] = [String(params.storeId), Number(params.year), Number(params.week)]
      db.setWeekClosed(storeId, year, week, 'admin', '2026-12-08T11:00:00Z')
      return HttpResponse.json(
        {
          storeId,
          year,
          week,
          closedAt: '2026-12-08T11:00:00Z',
          closedBy: 'admin',
          movements: [
            { id: 'm1', employeeId: 'e1', hours: -32, type: 'WEEK_CLOSURE', reason: 'x', year, weekNumber: week, storeId, createdAt: '2026-12-08T11:00:00Z', createdBy: 'admin' },
            { id: 'm2', employeeId: 'e2', hours: -36, type: 'WEEK_CLOSURE', reason: 'x', year, weekNumber: week, storeId, createdAt: '2026-12-08T11:00:00Z', createdBy: 'admin' },
          ],
        },
        { status: 201 },
      )
    }),
    ...overviewHandlers(db),
  )
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  const Wrapper = composeWrappers([withAuth({ roles }), withToasts, withConfirm, withQuery(client)])
  render(
    <Wrapper>
      <RouterProvider router={router} />
    </Wrapper>,
  )
  return { db, calls, client, user: userEvent.setup({ advanceTimers: () => {} }) }
}

const closeButton = () => screen.findByRole('button', { name: 'Close week' })
const planner = () => screen.findByRole('group', { name: 'Monday' })

describe('close week: availability', () => {
  it('offers an enabled button to an ADMIN on a week that has ended', async () => {
    setup(ENDED)
    expect(await closeButton()).toBeEnabled()
    expect(screen.queryByText('You can close this week after Sunday')).not.toBeInTheDocument()
  })

  it.each([
    ['current', CURRENT],
    ['future', FUTURE],
  ])('disables the button with an explanation on the %s week', async (_name, path) => {
    setup(path)
    const button = await closeButton()
    expect(button).toBeDisabled()
    expect(button).toHaveAccessibleDescription('You can close this week after Sunday')
  })

  it('does not offer the action to a MANAGER', async () => {
    setup(ENDED, { roles: ['MANAGER'] })
    await planner()
    expect(screen.queryByRole('button', { name: 'Close week' })).not.toBeInTheDocument()
    expect(screen.queryByText('You can close this week after Sunday')).not.toBeInTheDocument()
  })

  it('shows the badge and a read-only page when a closed week loads, and no button even for an ADMIN', async () => {
    setup(ENDED, { configure: (db) => db.setWeekClosed('s1', 2026, 49, 'maria', '2026-12-01T09:15:00Z') })
    expect(await screen.findByText('Closed by maria on 01/12/2026, 10:15')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Close week' })).not.toBeInTheDocument()
    expectReadOnly()
  })

  it('shows the badge to a MANAGER too', async () => {
    setup(ENDED, { roles: ['MANAGER'], configure: (db) => db.setWeekClosed('s1', 2026, 49) })
    expect(await screen.findByText(/^Closed by admin on /)).toBeInTheDocument()
  })
})

function expectReadOnly() {
  expect(screen.queryByRole('button', { name: /Delete shift/ })).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: "Customize this week's hours" })).toBeDisabled()
  for (const name of ['Add employees', 'Assign employees']) {
    for (const button of screen.queryAllByRole('button', { name })) expect(button).toBeDisabled()
  }
  for (const button of screen.queryAllByRole('button', { name: /^Remove / })) expect(button).toBeDisabled()
  for (const button of screen.queryAllByRole('button', { name: /^Edit / })) expect(button).toBeDisabled()
}

describe('close week: confirmation and result', () => {
  const withExactEmployee = (db: FakeWeekDb) => {
    db.setWeek('s1', 2026, 49, {
      assignments: [
        ...defaultAssignments(),
        makeAssignment({
          id: 'a3',
          employeeId: 'e3',
          employeeName: 'Cy Exact',
          contractedHours: 4,
          shifts: [makeShift({ id: 'sh9', assignmentId: 'a3', dayOfWeek: 3, startTime: '09:00', endTime: '13:00' })],
        }),
      ],
    })
  }

  it('previews the employees with a difference, with sign and effect, and what else happens', async () => {
    const { user, calls } = setup(ENDED, { configure: withExactEmployee })
    await user.click(await closeButton())

    const dialog = await screen.findByRole('alertdialog', { name: 'Close this week?' })
    const ana = within(dialog).getByRole('row', { name: /Ana Lopez/ })
    expect(ana).toHaveTextContent('8.00 h')
    expect(ana).toHaveTextContent('40.00 h')
    expect(ana).toHaveTextContent('−32.00 h')
    expect(ana).toHaveTextContent('Will be subtracted from the balance')
    expect(within(dialog).getByRole('row', { name: /Ben Ortiz/ })).toHaveTextContent('−36.00 h')
    expect(within(dialog).queryByRole('row', { name: /Cy Exact/ })).not.toBeInTheDocument()
    expect(dialog).toHaveTextContent('Employees exactly on their contracted hours create no movement')
    expect(dialog).toHaveTextContent('Employees will receive their schedule by email')
    expect(calls).toHaveLength(0)

    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(calls).toHaveLength(0)
  })

  it('says "added to the balance" for hours worked above the contract', async () => {
    const { user } = setup(ENDED, {
      configure: (db) =>
        db.setWeek('s1', 2026, 49, {
          assignments: [
            makeAssignment({
              id: 'a9',
              employeeId: 'e9',
              employeeName: 'Dan Over',
              contractedHours: 2,
              shifts: [makeShift({ id: 'sh8', assignmentId: 'a9', startTime: '09:00', endTime: '13:00' })],
            }),
          ],
        }),
    })
    await user.click(await closeButton())
    const row = within(await screen.findByRole('alertdialog')).getByRole('row', { name: /Dan Over/ })
    expect(row).toHaveTextContent('+2.00 h')
    expect(row).toHaveTextContent('Will be added to the balance')
  })

  it('explains that nothing will move when everybody is exactly on their contract', async () => {
    const { user } = setup(ENDED, { configure: (db) => db.setWeek('s1', 2026, 49, { assignments: [] }) })
    await user.click(await closeButton())
    expect(await screen.findByText(/No balance movements will be created/)).toBeInTheDocument()
  })

  it('closes the week: POST without body, toast, badge, read-only page and refreshed employee queries', async () => {
    const client = createTestQueryClient()
    client.setQueryData(queryKeys.employee('e1'), { id: 'e1' })
    client.setQueryData(queryKeys.balanceMovements('e2', { page: 0 }), { content: [] })
    const { user, calls, db } = setup(ENDED, { client })
    await user.click(await closeButton())
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Close week' }))

    expect(await screen.findByText('Closed by admin on 08/12/2026, 12:00')).toBeInTheDocument()
    expect(await screen.findByText('Week closed. 2 balance movements created.')).toBeInTheDocument()
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(calls).toEqual([{ path: '/api/v1/stores/s1/weeks/2026/49/close', hasBody: false }])
    expect(db.overviewRequests.length).toBeGreaterThanOrEqual(2)
    expect(screen.queryByRole('button', { name: 'Close week' })).not.toBeInTheDocument()
    expect(screen.getByText(/Week closed\. It can no longer be edited/)).toBeInTheDocument()
    expectReadOnly()
    expect(client.getQueryState(queryKeys.employee('e1'))?.isInvalidated).toBe(true)
    expect(client.getQueryState(queryKeys.balanceMovements('e2', { page: 0 }))?.isInvalidated).toBe(true)
  })
})

describe('close week: failures', () => {
  const failWith = (status: number, body: object) =>
    http.post(`${config.apiBaseUrl}/stores/s1/weeks/2026/49/close`, () => problem({ title: 'x', status, ...body }, status))

  const confirmClose = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(await closeButton())
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Close week' }))
  }

  it('409 WEEK_NOT_ENDED: explains it and leaves the week open', async () => {
    const { user, db } = setup(ENDED, { extra: [failWith(409, { code: 'WEEK_NOT_ENDED' })] })
    await confirmClose(user)
    expect(await screen.findByText('The week has not ended yet and cannot be closed.')).toBeInTheDocument()
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(db.isClosed('s1', 2026, 49)).toBe(false)
    expect(screen.getByRole('button', { name: 'Close week' })).toBeEnabled()
  })

  it('409 WEEK_ALREADY_CLOSED: explains it and refetches, so the page shows the week closed', async () => {
    const { user } = setup(ENDED, {
      extra: [
        http.post(`${config.apiBaseUrl}/stores/s1/weeks/2026/49/close`, () => {
          // Somebody else closed it in the meantime.
          dbRef.current?.setWeekClosed('s1', 2026, 49, 'other', '2026-12-08T10:00:00Z')
          return problem({ title: 'Conflict', status: 409, code: 'WEEK_ALREADY_CLOSED' }, 409)
        }),
      ],
      configure: (db) => {
        dbRef.current = db
      },
    })
    await confirmClose(user)
    expect(await screen.findByText('This week has already been closed.')).toBeInTheDocument()
    expect(await screen.findByText('Closed by other on 08/12/2026, 11:00')).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Close week' })).not.toBeInTheDocument())
  })

  it('403: shows the permission message', async () => {
    const { user } = setup(ENDED, { extra: [failWith(403, {})] })
    await confirmClose(user)
    expect(await screen.findByText("You don't have permission to do this.")).toBeInTheDocument()
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
  })
})

const dbRef: { current: FakeWeekDb | null } = { current: null }
