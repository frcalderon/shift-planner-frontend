import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse, type RequestHandler } from 'msw'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { routes } from '../../../app/routes'
import { config } from '../../../config'
import { composeWrappers, createTestQueryClient, withAuth, withConfirm, withQuery, withToasts } from '../../../test/render'
import { server } from '../../../test/server'
import { FakeWeekDb } from '../test/fakeWeekDb'
import { BEN, ANA } from '../test/fixtures'
import { overviewHandlers, problem } from '../test/overviewHandlers'

vi.mock('../../../auth/keycloak', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../auth/keycloak')>()),
  getAccessToken: async () => 'test-token',
}))

// "Today" is Tuesday 2026-12-08 (2026-W50): W49 has ended, W51 has not.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-08T12:00:00'))
})
afterEach(() => vi.useRealTimers())

const ENDED = '/stores/s1/weeks/2026/49'
const FUTURE = '/stores/s1/weeks/2026/51'

type PublishCall = { path: string; hasBody: boolean }

function setup(
  path: string,
  { roles = ['ADMIN'], configure = (_db: FakeWeekDb) => {}, extra = [] as RequestHandler[] } = {},
) {
  const db = new FakeWeekDb()
  configure(db)
  const calls: PublishCall[] = []
  server.use(
    ...extra,
    http.post(`${config.apiBaseUrl}/stores/:storeId/weeks/:year/:week/publish`, async ({ params, request }) => {
      calls.push({ path: new URL(request.url).pathname, hasBody: (await request.text()) !== '' })
      const [storeId, year, week] = [String(params.storeId), Number(params.year), Number(params.week)]
      const notifiedEmployeeIds = db.publish(storeId, year, week)
      return HttpResponse.json(
        { storeId, year, week, publishedAt: '2026-12-08T11:00:00Z', publishedBy: 'admin', notifiedEmployeeIds },
        { status: 201 },
      )
    }),
    ...overviewHandlers(db),
  )
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  const Wrapper = composeWrappers([withAuth({ roles }), withToasts, withConfirm, withQuery(createTestQueryClient())])
  render(
    <Wrapper>
      <RouterProvider router={router} />
    </Wrapper>,
  )
  return { db, calls, user: userEvent.setup({ advanceTimers: () => {} }) }
}

const publishButton = (name: 'Publish' | 'Publish changes' = 'Publish') => screen.findByRole('button', { name })
const dialog = () => screen.findByRole('alertdialog')
const confirmPublish = async (user: ReturnType<typeof userEvent.setup>, name: 'Publish' | 'Publish changes' = 'Publish') => {
  await user.click(await publishButton(name))
  await user.click(within(await dialog()).getByRole('button', { name }))
}

describe('publish week: first publication', () => {
  it('shows "Not published" and lists every assignee in the confirmation', async () => {
    const { user, calls } = setup(FUTURE)
    expect(await screen.findByText('Not published')).toBeInTheDocument()
    await user.click(await publishButton())
    const confirm = await screen.findByRole('alertdialog', { name: 'Publish this week?' })
    const recipients = within(within(confirm).getByRole('list', { name: 'Recipients' })).getAllByRole('listitem')
    expect(recipients.map((li) => li.textContent)).toEqual(['Ana Lopez(Assigned)', 'Ben Ortiz(Assigned)'])
    expect(calls).toHaveLength(0)

    await user.click(within(confirm).getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(calls).toHaveLength(0)
  })

  it('POSTs without body, toasts the notified count, refreshes and shows "Published by"', async () => {
    const { user, calls, db } = setup(FUTURE)
    await confirmPublish(user)

    expect(await screen.findByText('Week published. 2 employees notified by email.')).toBeInTheDocument()
    expect(calls).toEqual([{ path: '/api/v1/stores/s1/weeks/2026/51/publish', hasBody: false }])
    expect(await screen.findByText('Published by admin on 08/12/2026, 12:00')).toBeInTheDocument()
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(db.overviewRequests.length).toBeGreaterThanOrEqual(2)
    expect(screen.queryByText('Changed')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Publish changes' })).toBeEnabled()
  })

  it('lets a MANAGER publish too', async () => {
    const { user, calls } = setup(FUTURE, { roles: ['MANAGER'] })
    await confirmPublish(user)
    expect(await screen.findByText('Published by admin on 08/12/2026, 12:00')).toBeInTheDocument()
    expect(calls).toHaveLength(1)
  })
})

describe('publish week: changes after a publication', () => {
  const published = (db: FakeWeekDb) => {
    db.publish('s1', 2026, 51)
    db.updateAssignment(ANA, 30) // Ana changed
    db.removeAssignment(BEN) // Ben removed
  }

  it('shows "changes pending", marks the changed rows and lists the removed employees', async () => {
    setup(FUTURE, { configure: published })
    expect(await screen.findByText('Published by admin on 08/12/2026, 12:00 · changes pending')).toBeInTheDocument()
    const rows = await screen.findByRole('region', { name: 'Assigned employees' })
    expect(within(rows).getByText('Changed')).toBeInTheDocument()
    const removed = screen.getByRole('region', { name: 'Removed employees' })
    expect(within(removed).getByText('Ben Ortiz')).toBeInTheDocument()
  })

  it('shows no marker or removed list while nothing is pending', async () => {
    setup(FUTURE, { configure: (db) => db.publish('s1', 2026, 51) })
    expect(await screen.findByText('Published by admin on 08/12/2026, 12:00')).toBeInTheDocument()
    expect(screen.queryByText('Changed')).not.toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Removed employees' })).not.toBeInTheDocument()
  })

  it('publishes again notifying only the changed and the removed, then clears the pending state', async () => {
    const { user, calls } = setup(FUTURE, { configure: published })
    await user.click(await publishButton('Publish changes'))
    const confirm = await screen.findByRole('alertdialog', { name: 'Publish changes?' })
    const recipients = within(within(confirm).getByRole('list', { name: 'Recipients' })).getAllByRole('listitem')
    expect(recipients.map((li) => li.textContent)).toEqual(['Ana Lopez(Changed)', 'Ben Ortiz(Removed from the week)'])
    await user.click(within(confirm).getByRole('button', { name: 'Publish changes' }))

    expect(await screen.findByText('Week published. 2 employees notified by email.')).toBeInTheDocument()
    expect(calls).toHaveLength(1)
    await waitFor(() => expect(screen.queryByText(/changes pending/)).not.toBeInTheDocument())
    expect(screen.queryByText('Changed')).not.toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Removed employees' })).not.toBeInTheDocument()
  })

  it('uses the singular for one notified employee', async () => {
    const { user } = setup(FUTURE, {
      configure: (db) => {
        db.publish('s1', 2026, 51)
        db.updateAssignment(ANA, 30)
      },
    })
    await confirmPublish(user, 'Publish changes')
    expect(await screen.findByText('Week published. 1 employee notified by email.')).toBeInTheDocument()
  })

  it('publishing again with no changes says so in the confirmation and in the toast', async () => {
    const { user, calls } = setup(FUTURE, { configure: (db) => db.publish('s1', 2026, 51) })
    await user.click(await publishButton('Publish changes'))
    expect(await dialog()).toHaveTextContent('no emails will be sent')
    await user.click(within(await dialog()).getByRole('button', { name: 'Publish changes' }))
    expect(await screen.findByText('No changes, no emails sent')).toBeInTheDocument()
    expect(calls).toHaveLength(1)
  })
})

describe('publish week: availability', () => {
  it('disables the button on a closed week, with the reason', async () => {
    setup(FUTURE, { configure: (db) => db.setWeekClosed('s1', 2026, 51) })
    const button = await publishButton()
    expect(button).toBeDisabled()
    expect(button).toHaveAccessibleDescription('This week is closed')
  })

  it('disables the button on a week that has already ended, with the reason', async () => {
    setup(ENDED)
    const button = await publishButton()
    expect(button).toBeDisabled()
    expect(button).toHaveAccessibleDescription('This week has already ended')
  })

  it('keeps showing the publication badge on those weeks', async () => {
    setup(ENDED, { configure: (db) => db.publish('s1', 2026, 49) })
    expect(await screen.findByText('Published by admin on 08/12/2026, 12:00')).toBeInTheDocument()
  })
})

describe('publish week: 409 failures', () => {
  const failWith = (code: string) =>
    http.post(`${config.apiBaseUrl}/stores/s1/weeks/2026/51/publish`, () =>
      problem({ title: 'Conflict', status: 409, code }, 409),
    )

  it.each([
    ['WEEK_CLOSED', 'This week is closed and can no longer be changed.'],
    ['WEEK_ALREADY_ENDED', 'This week has already ended and can no longer be published.'],
    ['WEEK_WITHOUT_ASSIGNMENTS', 'There are no assignments in this week, so there is nothing to publish.'],
  ])('%s shows its message and closes the confirmation', async (code, message) => {
    const { user, db } = setup(FUTURE, { extra: [failWith(code)] })
    await confirmPublish(user)
    expect(await screen.findByText(message)).toBeInTheDocument()
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(db.isPublished('s1', 2026, 51)).toBe(false)
    await waitFor(() => expect(db.overviewRequests.length).toBeGreaterThanOrEqual(2))
  })

  it('WEEK_WITHOUT_ASSIGNMENTS: the first-publication confirmation of an empty week says nobody will be emailed', async () => {
    const { user } = setup(FUTURE, { configure: (db) => db.setWeek('s1', 2026, 51, { assignments: [] }) })
    await user.click(await publishButton())
    expect(await dialog()).toHaveTextContent('Nobody is assigned to this week')
  })
})
