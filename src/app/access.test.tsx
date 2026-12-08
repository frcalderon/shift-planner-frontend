import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { FORBIDDEN_MESSAGE } from '../api/errorMessages'
import type { Employee, Store } from '../api/types'
import { config } from '../config'
import { currentIsoWeek } from '../domain/isoWeek'
import { renderRoute, renderWithProviders, withAuth } from '../test/render'
import { server } from '../test/server'
import { QueryProvider } from './QueryProvider'
import { routes } from './routes'

// The shared `api` asks Keycloak for a token: answer with a fake one.
vi.mock('../auth/keycloak', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../auth/keycloak')>()),
  getAccessToken: async () => 'test-token',
}))

const url = (path: string) => `${config.apiBaseUrl}${path}`
const problem = (body: object, status: number) =>
  HttpResponse.json(body, { status, headers: { 'Content-Type': 'application/problem+json' } })
const forbidden = () => problem({ type: 'about:blank', title: 'Forbidden', status: 403, detail: 'Access denied' }, 403)

const store: Store = {
  id: 's1',
  name: 'Downtown',
  address: null,
  version: 1,
  createdAt: '',
  createdBy: '',
  updatedAt: '',
  updatedBy: '',
}
const employee: Employee = {
  id: 'e1',
  name: 'Ana Lopez',
  email: 'ana@example.com',
  defaultContractedHours: 37.5,
  currentBalance: 1,
  version: 1,
  createdAt: '',
  createdBy: '',
  updatedAt: '',
  updatedBy: '',
}
const pageOf = <T,>(content: T[]) => ({
  content,
  page: { number: 0, size: 20, totalElements: content.length, totalPages: 1 },
})

const asManager = { wrappers: [withAuth({ username: 'manager', roles: ['MANAGER'] })] }
const asAdmin = { wrappers: [withAuth({ username: 'admin', roles: ['ADMIN'] })] }

describe('user without an app role', () => {
  it('sees the "No access" page with a logout and makes no API call', async () => {
    const requests: string[] = []
    server.events.on('request:start', ({ request }) => requests.push(request.url))
    const logout = vi.fn()
    const user = userEvent.setup()
    renderRoute('/stores', { wrappers: [withAuth({ roles: ['offline_access'], logout })] })

    expect(await screen.findByRole('heading', { name: 'No access' })).toBeInTheDocument()
    expect(screen.queryByRole('navigation', { name: 'Main' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Logout' }))
    expect(logout).toHaveBeenCalled()
    expect(requests).toEqual([])
    server.events.removeAllListeners()
  })
})

describe('navigation and guarded routes', () => {
  it('shows the Managers entry to an ADMIN only', async () => {
    server.use(http.get(url('/stores'), () => HttpResponse.json(pageOf([store]))))
    const first = renderRoute('/stores', asAdmin)
    expect(await screen.findByRole('link', { name: 'Managers' })).toHaveAttribute('href', '/managers')
    first.unmount()

    renderRoute('/stores', asManager)
    await screen.findByRole('link', { name: 'Employees' })
    expect(screen.queryByRole('link', { name: 'Managers' })).not.toBeInTheDocument()
  })

  it('shows the Managers screen to an ADMIN', async () => {
    server.use(http.get(url('/managers'), () => HttpResponse.json([])), http.get(url('/stores'), () => HttpResponse.json(pageOf([]))))
    renderRoute('/managers', asAdmin)
    expect(await screen.findByRole('heading', { name: 'Managers' })).toBeInTheDocument()
  })

  it('shows the access page to a MANAGER who opens /managers directly', async () => {
    renderRoute('/managers', asManager)
    expect(await screen.findByRole('heading', { name: "You don't have access to this page" })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Managers' })).not.toBeInTheDocument()
  })
})

describe('stores as MANAGER or ADMIN', () => {
  const stores = () => server.use(http.get(url('/stores'), () => HttpResponse.json(pageOf([store]))))

  it('hides "New store" from a MANAGER and keeps it for an ADMIN', async () => {
    stores()
    const first = renderRoute('/stores', asAdmin)
    expect(await screen.findByRole('button', { name: 'New store' })).toBeInTheDocument()
    first.unmount()

    renderRoute('/stores', asManager)
    await screen.findByRole('link', { name: /Downtown/ })
    expect(screen.queryByRole('button', { name: 'New store' })).not.toBeInTheDocument()
  })

  it('tells a MANAGER without stores to ask an administrator, without a create CTA', async () => {
    server.use(http.get(url('/stores'), () => HttpResponse.json(pageOf([]))))
    renderRoute('/stores', asManager)
    expect(await screen.findByText('You have no stores assigned yet. Ask an administrator.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /store/i })).not.toBeInTheDocument()
  })

  it('still offers the create CTA to an ADMIN without stores', async () => {
    server.use(http.get(url('/stores'), () => HttpResponse.json(pageOf([]))))
    renderRoute('/stores', asAdmin)
    expect(await screen.findByRole('button', { name: 'Create a store' })).toBeInTheDocument()
  })

  it('hides Edit and Delete on the store detail from a MANAGER', async () => {
    server.use(http.get(url('/stores/s1'), () => HttpResponse.json(store)))
    const first = renderRoute('/stores/s1', asAdmin)
    expect(await screen.findByRole('button', { name: 'Edit' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Delete' })).toBeInTheDocument()
    first.unmount()

    renderRoute('/stores/s1', asManager)
    await screen.findByRole('heading', { name: 'Downtown' })
    expect(screen.queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Default opening hours' })).toBeInTheDocument()
  })
})

describe('employees and balance as MANAGER or ADMIN', () => {
  const handlers = () =>
    server.use(
      http.get(url('/employees'), () => HttpResponse.json(pageOf([employee]))),
      http.get(url('/employees/e1'), () => HttpResponse.json(employee)),
      http.get(url('/employees/e1/balance/movements'), () => HttpResponse.json(pageOf([]))),
    )

  it('hides "New employee" from a MANAGER', async () => {
    handlers()
    const first = renderRoute('/employees', asAdmin)
    expect(await screen.findByRole('button', { name: 'New employee' })).toBeInTheDocument()
    first.unmount()

    renderRoute('/employees', asManager)
    await screen.findByRole('link', { name: 'Ana Lopez' })
    expect(screen.queryByRole('button', { name: 'New employee' })).not.toBeInTheDocument()
  })

  it('hides Edit, Delete and "Adjust balance" on the employee detail from a MANAGER', async () => {
    handlers()
    const first = renderRoute('/employees/e1', asAdmin)
    expect(await screen.findByRole('button', { name: 'Edit' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Delete' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Adjust balance' })).toBeInTheDocument()
    first.unmount()

    renderRoute('/employees/e1', asManager)
    await screen.findByRole('heading', { name: /Ana Lopez/ })
    await screen.findByRole('heading', { name: 'Balance history' })
    expect(screen.queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Adjust balance' })).not.toBeInTheDocument()
  })
})

describe('403 on store-scoped screens', () => {
  const denied = 'You don\'t have access to this store'

  it('shows the store access page on the store detail', async () => {
    server.use(http.get(url('/stores/s1'), forbidden))
    renderRoute('/stores/s1', asManager)
    expect(await screen.findByRole('heading', { name: denied })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to stores' })).toHaveAttribute('href', '/stores')
  })

  it('shows the store access page on the default hours', async () => {
    server.use(
      http.get(url('/stores/s1'), forbidden),
      http.get(url('/stores/s1/default-hours'), forbidden),
    )
    renderRoute('/stores/s1/hours', asManager)
    expect(await screen.findByRole('heading', { name: denied })).toBeInTheDocument()
  })

  it('shows the store access page in the planner and keeps the store selector usable', async () => {
    const { year, week } = currentIsoWeek()
    const mine: Store = { ...store, id: 's2', name: 'Uptown' }
    server.use(
      http.get(url('/stores'), () => HttpResponse.json(pageOf([mine]))),
      http.get(url('/stores/s1/weeks/:year/:week'), forbidden),
      http.get(url('/stores/s2/weeks/:year/:week'), () => problem({ title: 'Not Found', status: 404 }, 404)),
    )
    const user = userEvent.setup()
    renderRoute(`/stores/s1/weeks/${year}/${week}`, asManager)
    expect(await screen.findByRole('heading', { name: denied })).toBeInTheDocument()
    const selector = await screen.findByRole('combobox', { name: 'Store' })
    await user.selectOptions(selector, 'Uptown')
    expect(await screen.findByRole('heading', { name: 'Store not found' })).toBeInTheDocument()
  })
})

describe('store 403 gate', () => {
  const denied = "You don't have access to this store"

  it('"Try again" shows the store once it has been assigned', async () => {
    let assigned = false
    server.use(http.get(url('/stores/s1'), () => (assigned ? HttpResponse.json(store) : forbidden())))
    const user = userEvent.setup()
    renderRoute('/stores/s1', asManager)
    expect(await screen.findByRole('heading', { name: denied })).toBeInTheDocument()
    assigned = true
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Downtown' })).toBeInTheDocument()
  })

  it('does not show a stale 403 after switching to another store', async () => {
    server.use(
      http.get(url('/stores/s1'), forbidden),
      http.get(url('/stores/s2'), () => HttpResponse.json({ ...store, id: 's2', name: 'Uptown' })),
    )
    const router = createMemoryRouter(routes, { initialEntries: ['/stores/s1'] })
    renderWithProviders(<RouterProvider router={router} />, asManager)
    expect(await screen.findByRole('heading', { name: denied })).toBeInTheDocument()
    await act(() => router.navigate('/stores/s2'))
    expect(await screen.findByRole('heading', { level: 1, name: 'Uptown' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: denied })).not.toBeInTheDocument()
  })

  it('is not tripped by a 403 on a sub-query only', async () => {
    server.use(
      http.get(url('/stores/s1'), () => HttpResponse.json(store)),
      http.get(url('/stores/s1/default-hours'), forbidden),
    )
    renderRoute('/stores/s1/hours', asManager)
    await waitFor(() => expect(screen.queryByText('Loading…')).not.toBeInTheDocument())
    expect(screen.queryByRole('heading', { name: denied })).not.toBeInTheDocument()
  })

  it.each([
    ['/stores/new', 400],
    ['/stores/garbage', 404],
  ])('shows the not-found state for %s as a MANAGER', async (path, status) => {
    server.use(http.get(url('/stores/:id'), () => problem({ title: 'Error', status }, status)))
    renderRoute(path, asManager)
    expect(await screen.findByRole('heading', { name: 'Store not found' })).toBeInTheDocument()
  })
})

describe('403 on a mutation', () => {
  it('shows the permission toast', async () => {
    server.use(
      http.get(url('/stores/s1'), () => HttpResponse.json(store)),
      http.delete(url('/stores/s1'), forbidden),
    )
    const user = userEvent.setup()
    renderRoute('/stores/s1', { wrappers: [QueryProvider, ...asAdmin.wrappers] })
    await user.click(await screen.findByRole('button', { name: 'Delete' }))
    const dialog = await screen.findByRole('alertdialog')
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(screen.getAllByText(FORBIDDEN_MESSAGE).length).toBeGreaterThan(0))
  })
})
