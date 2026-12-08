import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it, vi } from 'vitest'
import type { Manager, Store } from '../../api/types'
import { config } from '../../config'
import { renderRoute, withAuth } from '../../test/render'
import { server } from '../../test/server'
import { UNAVAILABLE_MESSAGE } from './messages'

vi.mock('../../auth/keycloak', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../auth/keycloak')>()),
  getAccessToken: async () => 'test-token',
}))

const url = (path: string) => `${config.apiBaseUrl}${path}`
const problem = (body: object, status: number) =>
  HttpResponse.json(body, { status, headers: { 'Content-Type': 'application/problem+json' } })

const store = (id: string, name: string): Store => ({
  id,
  name,
  address: null,
  version: 1,
  createdAt: '2026-01-01T00:00:00Z',
  createdBy: 'system',
  updatedAt: '2026-01-01T00:00:00Z',
  updatedBy: 'system',
})
const STORES = [store('s1', 'Downtown'), store('s2', 'Uptown'), store('s3', 'Harbor')]
const storePage = () => HttpResponse.json({ content: STORES, page: { number: 0, size: 100, totalElements: 3, totalPages: 1 } })
const MARTA: Manager = { id: 'kc|marta/1', username: 'marta', firstName: 'Marta', lastName: 'Gómez', email: 'marta@example.com' }
const BOB: Manager = { id: 'bob-id', username: 'bob' }

type Setup = { managers?: Manager[]; assigned?: Record<string, string[]> }

function mockApi({ managers = [MARTA, BOB], assigned = { [MARTA.id]: ['s1'], [BOB.id]: [] } }: Setup = {}) {
  server.use(
    http.get(url('/managers'), () => HttpResponse.json(managers)),
    http.get(url('/stores'), storePage),
    http.get(url('/managers/:id/stores'), ({ params }) => {
      const id = decodeURIComponent(String(params.id))
      return HttpResponse.json({ managerId: id, storeIds: assigned[id] ?? [] })
    }),
  )
}

describe('managers screen', () => {
  it('lists managers with name, username, email and their stores', async () => {
    mockApi()
    renderRoute('/managers')
    expect(await screen.findByText('Marta Gómez')).toBeInTheDocument()
    expect(screen.getByText('marta · marta@example.com')).toBeInTheDocument()
    expect(await screen.findByText('1 store: Downtown')).toBeInTheDocument()
    expect(screen.getByText('bob')).toBeInTheDocument()
    expect(await screen.findByText('No stores assigned')).toBeInTheDocument()
  })

  it('shows an empty state when there are no managers', async () => {
    mockApi({ managers: [] })
    renderRoute('/managers')
    expect(await screen.findByText('No managers')).toBeInTheDocument()
  })

  it('shows a retry message on 503 and loads the list after Try again', async () => {
    mockApi()
    let calls = 0
    server.use(
      http.get(url('/managers'), () => {
        calls += 1
        return calls === 1 ? problem({ title: 'Service Unavailable', status: 503 }, 503) : HttpResponse.json([BOB])
      }),
    )
    const user = userEvent.setup()
    renderRoute('/managers')
    expect(await screen.findByText(UNAVAILABLE_MESSAGE)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('bob')).toBeInTheDocument()
  })

  it('is not reachable by a MANAGER (no request is made)', async () => {
    const requests: string[] = []
    server.events.on('request:start', ({ request }) => requests.push(request.url))
    renderRoute('/managers', { wrappers: [withAuth({ username: 'manager', roles: ['MANAGER'] })] })
    expect(await screen.findByRole('heading', { name: "You don't have access to this page" })).toBeInTheDocument()
    expect(requests.filter((item) => item.includes('/managers'))).toEqual([])
    server.events.removeAllListeners()
  })
})

describe('store names failure', () => {
  it('shows a notice with Retry when the stores cannot be loaded, then the names', async () => {
    mockApi()
    let calls = 0
    server.use(
      http.get(url('/stores'), () => {
        calls += 1
        return calls === 1 ? problem({ title: 'Internal Server Error', status: 500 }, 500) : storePage()
      }),
    )
    const user = userEvent.setup()
    renderRoute('/managers')
    expect(await screen.findByText(/Couldn't load store names/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Retry' }))
    expect(await screen.findByText('1 store: Downtown')).toBeInTheDocument()
    expect(screen.queryByText(/Couldn't load store names/)).not.toBeInTheDocument()
  })
})

describe('edit stores dialog', () => {
  const open = async (name = 'Marta Gómez') => {
    const user = userEvent.setup()
    renderRoute('/managers')
    await user.click(await screen.findByRole('button', { name: `Edit stores of ${name}` }))
    const dialog = await screen.findByRole('dialog')
    await within(dialog).findByRole('checkbox', { name: /Downtown/ })
    return { user, dialog }
  }

  it('preselects the assigned stores, filters by search and saves the new set', async () => {
    mockApi()
    let body: unknown
    let path = ''
    server.use(
      http.put(url('/managers/:id/stores'), async ({ request }) => {
        body = await request.json()
        path = new URL(request.url).pathname
        return HttpResponse.json({ managerId: MARTA.id, storeIds: ['s1', 's3'] })
      }),
    )
    const { user, dialog } = await open()
    expect(within(dialog).getByRole('checkbox', { name: /Downtown/ })).toBeChecked()
    expect(within(dialog).getByRole('checkbox', { name: /Harbor/ })).not.toBeChecked()
    expect(within(dialog).getByRole('button', { name: 'Save' })).toBeDisabled()

    await user.type(within(dialog).getByLabelText('Search stores'), 'harb')
    expect(within(dialog).queryByRole('checkbox', { name: /Downtown/ })).not.toBeInTheDocument()
    await user.click(within(dialog).getByRole('checkbox', { name: /Harbor/ }))
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(body).toEqual({ storeIds: ['s1', 's3'] }))
    expect(path.endsWith(`/managers/${encodeURIComponent(MARTA.id)}/stores`)).toBe(true)
    expect(await screen.findByText('Stores of Marta Gómez updated.')).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('can remove every store (sends an empty list)', async () => {
    mockApi()
    let body: unknown
    server.use(
      http.put(url('/managers/:id/stores'), async ({ request }) => {
        body = await request.json()
        return HttpResponse.json({ managerId: MARTA.id, storeIds: [] })
      }),
    )
    const { user, dialog } = await open()
    await user.click(within(dialog).getByRole('checkbox', { name: /Downtown/ }))
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(body).toEqual({ storeIds: [] }))
  })

  it('refreshes the manager stores after saving', async () => {
    mockApi()
    let current = ['s1']
    server.use(
      http.get(url('/managers/:id/stores'), ({ params }) =>
        HttpResponse.json({ managerId: decodeURIComponent(String(params.id)), storeIds: current }),
      ),
      http.put(url('/managers/:id/stores'), async () => {
        current = ['s1', 's2']
        return HttpResponse.json({ managerId: MARTA.id, storeIds: current })
      }),
    )
    const { user, dialog } = await open()
    await user.click(within(dialog).getByRole('checkbox', { name: /Uptown/ }))
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    expect(await screen.findByText('2 stores: Downtown, Uptown')).toBeInTheDocument()
  })

  it('offers Retry when saving fails with 503', async () => {
    mockApi()
    let calls = 0
    server.use(
      http.put(url('/managers/:id/stores'), () => {
        calls += 1
        return calls === 1
          ? problem({ title: 'Service Unavailable', status: 503 }, 503)
          : HttpResponse.json({ managerId: MARTA.id, storeIds: ['s1', 's2'] })
      }),
    )
    const { user, dialog } = await open()
    await user.click(within(dialog).getByRole('checkbox', { name: /Uptown/ }))
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    expect(await within(dialog).findByText(UNAVAILABLE_MESSAGE)).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Retry' }))
    expect(await screen.findByText('Stores of Marta Gómez updated.')).toBeInTheDocument()
    expect(calls).toBe(2)
  })

  it('shows the 404 detail and reloads the stores', async () => {
    mockApi()
    let storeLists = 0
    server.use(
      http.get(url('/stores'), () => {
        storeLists += 1
        return storePage()
      }),
      http.put(url('/managers/:id/stores'), () =>
        problem({ title: 'Not Found', status: 404, detail: 'Stores not found: [s9]' }, 404),
      ),
    )
    const { user, dialog } = await open()
    const before = storeLists
    await user.click(within(dialog).getByRole('checkbox', { name: /Uptown/ }))
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    expect(await within(dialog).findByText('Stores not found: [s9]')).toBeInTheDocument()
    await waitFor(() => expect(storeLists).toBeGreaterThan(before))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('detects changes against the refetched assignment after a 404', async () => {
    mockApi()
    let current = ['s1']
    server.use(
      http.get(url('/managers/:id/stores'), ({ params }) =>
        HttpResponse.json({ managerId: decodeURIComponent(String(params.id)), storeIds: current }),
      ),
      http.put(url('/managers/:id/stores'), () => {
        current = ['s1', 's2'] // someone else assigned the same store meanwhile
        return problem({ title: 'Not Found', status: 404, detail: 'Stores not found: [s9]' }, 404)
      }),
    )
    const { user, dialog } = await open()
    await user.click(within(dialog).getByRole('checkbox', { name: /Uptown/ }))
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    expect(await within(dialog).findByText('Stores not found: [s9]')).toBeInTheDocument()
    await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Save' })).toBeDisabled())
  })
})
