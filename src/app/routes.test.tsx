import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { config } from '../config'
import { axeViolations } from '../test/axe'
import { server } from '../test/server'
import { renderRoute, withAuth } from '../test/render'
import { currentIsoWeek, formatWeekLabel } from '../domain/isoWeek'
import { FakeWeekDb } from '../features/planner/test/fakeWeekDb'
import { makeStore } from '../features/planner/test/fixtures'
import { overviewHandlers } from '../features/planner/test/overviewHandlers'
import { LAST_STORE_KEY } from './lastStore'

// The shared `api` asks Keycloak for a token: answer with a fake one.
vi.mock('../auth/keycloak', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../auth/keycloak')>()),
  getAccessToken: async () => 'test-token',
}))

const store = { id: 's1', name: 'Downtown', address: null, version: 0, createdAt: '', createdBy: '', updatedAt: '', updatedBy: '' }

const heading = (name: string | RegExp) => screen.findByRole('heading', { name, level: 1 })

describe('routing', () => {
  beforeEach(() => {
    localStorage.clear()
    server.use(
      http.get(`${config.apiBaseUrl}/stores`, () =>
        HttpResponse.json({ content: [store], page: { number: 0, size: 20, totalElements: 1, totalPages: 1 } }),
      ),
      http.get(`${config.apiBaseUrl}/stores/s1`, () => HttpResponse.json(store)),
    )
  })

  it('shows the app name and the user menu slot in the shell', async () => {
    renderRoute('/stores')
    expect(await screen.findByText('Shift Planner')).toBeInTheDocument()
    expect(screen.getByTestId('user-menu-slot')).toBeInTheDocument()
  })

  it('has a skip link, a labelled main navigation and a main landmark', async () => {
    renderRoute('/stores')
    await screen.findByText('Shift Planner')
    expect(screen.getByRole('link', { name: 'Skip to main content' })).toHaveAttribute('href', '#main')
    expect(screen.getByRole('main')).toHaveAttribute('id', 'main')
    expect(screen.getByRole('navigation', { name: 'Main' })).toBeInTheDocument()
    expect(screen.getByRole('banner')).toBeInTheDocument()
  })

  it('has no detectable accessibility violations on the stores list (axe smoke)', async () => {
    renderRoute('/stores')
    await screen.findByText('Downtown')
    expect(await axeViolations()).toEqual([])
  })

  it('toggles the mobile menu and closes it after navigating', async () => {
    const user = userEvent.setup()
    renderRoute('/stores')
    const toggle = await screen.findByRole('button', { name: 'Menu' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(toggle).toHaveAttribute('aria-controls', screen.getByRole('navigation', { name: 'Main' }).id)
    await user.click(toggle)
    expect(screen.getByRole('button', { name: 'Close menu' })).toHaveAttribute('aria-expanded', 'true')
    await user.click(screen.getByRole('link', { name: 'Employees' }))
    expect(await screen.findByRole('button', { name: 'Menu' })).toHaveAttribute('aria-expanded', 'false')
  })

  it('closes the mobile menu with Escape and returns focus to the toggle', async () => {
    const user = userEvent.setup()
    renderRoute('/stores')
    await user.click(await screen.findByRole('button', { name: 'Menu' }))
    screen.getByRole('link', { name: 'Employees' }).focus()
    await user.keyboard('{Escape}')
    const toggle = screen.getByRole('button', { name: 'Menu' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(toggle).toHaveFocus()
  })

  it('shows the user menu with the current user in the shell', async () => {
    const logout = vi.fn()
    const user = userEvent.setup()
    renderRoute('/stores', { wrappers: [withAuth({ username: 'manager', roles: ['MANAGER', 'offline_access'], logout })] })
    expect(await screen.findByText('manager')).toBeInTheDocument()
    expect(screen.getByLabelText('Roles')).toHaveTextContent(/^MANAGER$/)
    await user.click(screen.getByRole('button', { name: 'Logout' }))
    expect(logout).toHaveBeenCalledTimes(1)
  })

  it('navigates with the nav links', async () => {
    server.use(
      http.get(`${config.apiBaseUrl}/employees`, () =>
        HttpResponse.json({ content: [], page: { number: 0, size: 20, totalElements: 0, totalPages: 0 } }),
      ),
    )
    const user = userEvent.setup()
    renderRoute('/stores')
    await user.click(screen.getByRole('link', { name: 'Employees' }))
    expect(await heading('Employees')).toBeInTheDocument()
    await user.click(screen.getByRole('link', { name: 'Stores' }))
    expect(await heading('Stores')).toBeInTheDocument()
  })

  it('shows the 404 page for unknown routes, keeping the shell', async () => {
    renderRoute('/nope/nothing')
    expect(await heading('Page not found')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Employees' })).toBeInTheDocument()
  })

  it('redirects / to /stores when there is no last store', async () => {
    renderRoute('/')
    expect(await heading('Stores')).toBeInTheDocument()
  })

  it('redirects / to the planner of the last store and current ISO week', async () => {
    localStorage.setItem(LAST_STORE_KEY, 'abc')
    server.use(...overviewHandlers(new FakeWeekDb([makeStore({ id: 'abc' })])))
    const current = currentIsoWeek()
    renderRoute('/')
    expect(await heading(formatWeekLabel(current))).toBeInTheDocument()
  })

  it.each([
    ['/stores/s1', 'Downtown'],
  ])('renders param route %s', async (path, title) => {
    renderRoute(path)
    expect(await heading(title)).toBeInTheDocument()
  })

  it('renders the employee detail route', async () => {
    const employee = {
      id: 'e7',
      name: 'Ana Lopez',
      email: 'ana@example.com',
      defaultContractedHours: 40,
      currentBalance: 0,
      version: 0,
      createdAt: '',
      updatedAt: '',
    }
    server.use(http.get(`${config.apiBaseUrl}/employees/e7`, () => HttpResponse.json(employee)))
    renderRoute('/employees/e7')
    expect(await heading('Ana Lopez')).toBeInTheDocument()
  })

  it('mounts the week planner under the week route and remembers the store', async () => {
    server.use(...overviewHandlers(new FakeWeekDb([makeStore({ id: 's9' })])))
    renderRoute('/stores/s9/weeks/2026/10')
    expect(await heading('2026-W10 · 2–8 Mar 2026')).toBeInTheDocument()
    await waitFor(() => expect(localStorage.getItem(LAST_STORE_KEY)).toBe('s9'))
  })

  it('marks Planner (not Stores) as the current section on week routes', async () => {
    server.use(...overviewHandlers(new FakeWeekDb([makeStore({ id: 's9' })])))
    renderRoute('/stores/s9/weeks/2026/10')
    await heading(/2026-W10/)
    expect(screen.getByRole('link', { name: 'Planner' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('link', { name: 'Stores' })).not.toHaveAttribute('aria-current')
    expect(screen.getByRole('link', { name: 'Employees' })).not.toHaveAttribute('aria-current')
  })

  it.each([
    ['/stores', 'Stores'],
    ['/stores/s1', 'Stores'],
    ['/employees', 'Employees'],
  ])('marks %s as the %s section', async (path, label) => {
    server.use(
      http.get(`${config.apiBaseUrl}/employees`, () =>
        HttpResponse.json({ content: [], page: { number: 0, size: 20, totalElements: 0, totalPages: 0 } }),
      ),
    )
    renderRoute(path)
    await screen.findByRole('heading', { level: 1 })
    const current = screen.getAllByRole('link').filter((link) => link.getAttribute('aria-current') === 'page')
    expect(current.map((link) => link.textContent)).toEqual([label])
  })
})
