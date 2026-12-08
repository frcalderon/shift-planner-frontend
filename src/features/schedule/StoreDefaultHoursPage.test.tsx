import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it, vi } from 'vitest'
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

const store = { id: 's1', name: 'Downtown', address: null, version: 1, createdAt: '', createdBy: '', updatedAt: '', updatedBy: '' }
type Day = { dayOfWeek: number; closed: boolean; opensAt: string | null; closesAt: string | null }
const closedWeek = (): { days: Day[] } => ({
  days: [1, 2, 3, 4, 5, 6, 7].map((dayOfWeek) => ({ dayOfWeek, closed: true, opensAt: null, closesAt: null })),
})
const withDay = (week: { days: Day[] }, dayOfWeek: number, opensAt: string, closesAt: string) => ({
  days: week.days.map((day) => (day.dayOfWeek === dayOfWeek ? { dayOfWeek, closed: false, opensAt, closesAt } : day)),
})

function useBackend(hours: { days: Day[] }) {
  const puts: unknown[] = []
  let current = hours
  server.use(
    http.get(url('/stores/s1'), () => HttpResponse.json(store)),
    http.get(url('/stores/s1/default-hours'), () => HttpResponse.json(current)),
    http.put(url('/stores/s1/default-hours'), async ({ request }) => {
      const body = (await request.json()) as { days: Day[] }
      puts.push(body)
      current = body
      return HttpResponse.json(body)
    }),
  )
  return puts
}

const row = (day: string) => within(screen.getByRole('group', { name: day }))

describe('store default hours page', () => {
  it('shows an info hint for an unconfigured store (all days closed)', async () => {
    useBackend(closedWeek())
    renderRoute('/stores/s1/hours')
    expect(await screen.findByRole('heading', { name: 'Default opening hours' })).toBeInTheDocument()
    expect(screen.getByText(/closed all week/)).toBeInTheDocument()
    expect(screen.getAllByRole('checkbox', { name: 'Closed' })).toHaveLength(7)
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
  })

  it('edits and saves exactly 7 days in the API shape, then toasts and clears the hint', async () => {
    const puts = useBackend(closedWeek())
    const user = userEvent.setup()
    renderRoute('/stores/s1/hours')
    await screen.findByRole('heading', { name: 'Default opening hours' })

    await user.click(row('Monday').getByRole('checkbox', { name: 'Closed' }))
    fireEvent.change(row('Monday').getByLabelText('Opens'), { target: { value: '09:30' } })
    fireEvent.change(row('Monday').getByLabelText('Closes'), { target: { value: '21:00' } })
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(await screen.findByText('Opening hours saved.')).toBeInTheDocument()
    expect(puts).toEqual([withDay(closedWeek(), 1, '09:30', '21:00')])
    expect((puts[0] as { days: Day[] }).days).toHaveLength(7)
    expect(screen.queryByText(/closed all week/)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
  })

  it('blocks Save while a row is invalid', async () => {
    const puts = useBackend(withDay(closedWeek(), 1, '09:00', '17:00'))
    renderRoute('/stores/s1/hours')
    await screen.findByRole('heading', { name: 'Default opening hours' })
    fireEvent.change(row('Monday').getByLabelText('Closes'), { target: { value: '08:00' } })
    expect(row('Monday').getByText('The closing time must be after the opening time.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
    expect(puts).toEqual([])
  })

  it('maps a 400 field error to the right row', async () => {
    useBackend(withDay(closedWeek(), 3, '09:00', '17:00'))
    server.use(
      http.put(url('/stores/s1/default-hours'), () =>
        problem(
          { status: 400, title: 'Bad Request', errors: [{ field: 'days[2].closesAt', code: 'InvalidTimeGranularity', message: 'x' }] },
          400,
        ),
      ),
    )
    const user = userEvent.setup()
    renderRoute('/stores/s1/hours')
    await screen.findByRole('heading', { name: 'Default opening hours' })
    fireEvent.change(row('Wednesday').getByLabelText('Closes'), { target: { value: '18:00' } })
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(await row('Wednesday').findByText('Times must be on a 15-minute grid.')).toBeInTheDocument()
    expect(row('Wednesday').getByLabelText('Closes')).toBeInvalid()
    expect(row('Tuesday').queryByText('Times must be on a 15-minute grid.')).not.toBeInTheDocument()

    // Editing the field drops its server error.
    fireEvent.change(row('Wednesday').getByLabelText('Closes'), { target: { value: '18:15' } })
    expect(row('Wednesday').queryByText('Times must be on a 15-minute grid.')).not.toBeInTheDocument()
  })

  it('resets the edits to the saved hours', async () => {
    useBackend(withDay(closedWeek(), 1, '09:00', '17:00'))
    const user = userEvent.setup()
    renderRoute('/stores/s1/hours')
    await screen.findByRole('heading', { name: 'Default opening hours' })
    fireEvent.change(row('Monday').getByLabelText('Closes'), { target: { value: '20:00' } })
    await user.click(screen.getByRole('button', { name: 'Reset' }))
    expect(row('Monday').getByLabelText('Closes')).toHaveValue('17:00')
  })

  it('asks before leaving with unsaved changes', async () => {
    useBackend(closedWeek())
    const user = userEvent.setup()
    renderRoute('/stores/s1/hours')
    await screen.findByRole('heading', { name: 'Default opening hours' })
    await user.click(row('Monday').getByRole('checkbox', { name: 'Closed' }))

    await user.click(screen.getByRole('link', { name: /Back to Downtown/ }))
    const dialog = await screen.findByRole('alertdialog', { name: 'Discard changes?' })
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(screen.getByRole('heading', { name: 'Default opening hours' })).toBeInTheDocument()

    await user.click(screen.getByRole('link', { name: /Back to Downtown/ }))
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Discard' }))
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Default opening hours' })).not.toBeInTheDocument())
  })

  it('shows a not-found state for an unknown store', async () => {
    server.use(
      http.get(url('/stores/s1'), () => problem({ status: 404, title: 'Not Found', code: 'STORE_NOT_FOUND' }, 404)),
      http.get(url('/stores/s1/default-hours'), () => problem({ status: 404, title: 'Not Found' }, 404)),
    )
    renderRoute('/stores/s1/hours')
    expect(await screen.findByText('Store not found')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to stores' })).toHaveAttribute('href', '/stores')
  })
})
