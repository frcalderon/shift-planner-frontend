import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { renderRoute } from '../test/render'
import { currentIsoWeek } from '../domain/isoWeek'
import { LAST_STORE_KEY } from './lastStore'

const heading = (name: string | RegExp) => screen.findByRole('heading', { name, level: 1 })

describe('routing', () => {
  beforeEach(() => localStorage.clear())

  it('shows the app name and the user menu slot in the shell', async () => {
    renderRoute('/stores')
    expect(await screen.findByText('Shift Planner')).toBeInTheDocument()
    expect(screen.getByTestId('user-menu-slot')).toBeInTheDocument()
  })

  it('navigates with the nav links', async () => {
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
    const { year, week } = currentIsoWeek()
    renderRoute('/')
    expect(await heading(`Store abc - ${year}-W${week}`)).toBeInTheDocument()
  })

  it.each([
    ['/stores/s1', 'Store s1'],
    ['/employees/e7', 'Employee e7'],
  ])('renders param route %s', async (path, title) => {
    renderRoute(path)
    expect(await heading(title)).toBeInTheDocument()
  })

  it('mounts the local planner under the week route and remembers the store', async () => {
    renderRoute('/stores/s9/weeks/2026/10')
    expect(await heading('Store s9 - 2026-W10')).toBeInTheDocument()
    expect(localStorage.getItem(LAST_STORE_KEY)).toBe('s9')
  })
})
