import { render, screen, waitFor, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { routes } from '../../../app/routes'
import { dragInColumn } from '../../../test/pointer'
import { composeWrappers, withAuth, withConfirm, withQuery, withToasts } from '../../../test/render'
import { server } from '../../../test/server'
import { FakeWeekDb } from '../test/fakeWeekDb'
import { defaultAssignments, makeAssignment, makeShift, makeStore } from '../test/fixtures'
import { overviewHandlers } from '../test/overviewHandlers'
import { StrictShiftBackend } from '../test/shiftHandlers'

vi.mock('../../../auth/keycloak', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../auth/keycloak')>()),
  getAccessToken: async () => 'test-token',
}))

// Axis starts at 09:00 and every 15-minute cell is 20 px high.
const y = (time: string) => ((Number(time.slice(0, 2)) * 60 + Number(time.slice(3)) - 540) / 15) * 20 + 10

/** Ana: Mon 09:00–13:00 and 15:00–19:00 (8 h of 40 h); Ben: Tue 4 h. `otherStore` gives Ana a shift in store s2. */
async function setup({ otherStore }: { otherStore?: ReturnType<typeof makeShift>[] } = {}) {
  const db = new FakeWeekDb()
  const weeks = [{ storeId: 's1', year: 2026, week: 50, plan: { assignments: defaultAssignments() } }]
  if (otherStore) {
    db.stores.push(makeStore({ id: 's2', name: 'Centro' }))
    weeks.push({
      storeId: 's2',
      year: 2026,
      week: 50,
      plan: { assignments: [makeAssignment({ id: 'a9', employeeId: 'e1', employeeName: 'Ana Lopez', shifts: otherStore })] },
    })
  }
  const backend = new StrictShiftBackend(db, weeks)
  server.use(...overviewHandlers(db), ...backend.handlers())
  const router = createMemoryRouter(routes, { initialEntries: ['/stores/s1/weeks/2026/50'] })
  const Wrapper = composeWrappers([withAuth(), withToasts, withConfirm, withQuery()])
  render(
    <Wrapper>
      <RouterProvider router={router} />
    </Wrapper>,
  )
  const employees = await screen.findByRole('region', { name: 'Assigned employees' })
  const day = (name: string) => screen.getByRole('group', { name })
  const block = (id: string) => document.querySelector<HTMLElement>(`[data-shift-id="${id}"][data-drag-role]`)!
  const dayTotal = (name: string) => screen.getByText(name, { selector: 'div' }).textContent
  const anaLine = () => within(employees).getAllByTestId('assignment-stats')[0].textContent
  const summaryAna = () =>
    within(within(screen.getByRole('table')).getByRole('row', { name: /Ana Lopez/ }))
      .getAllByRole('cell')
      .map((c) => c.textContent)
  return { backend, db, day, block, dayTotal, anaLine, summaryAna }
}

describe('live weekly stats while dragging', () => {
  it('updates the day total, the employee line and the summary before the pointer is released', async () => {
    const { day, dayTotal, anaLine, summaryAna } = await setup()
    expect(dayTotal('Wednesday')).toBe('WednesdayPlanned: 0.00 h')
    expect(anaLine()).toBe('8.00 h / 40.00 h → −32.00 h · 1 day worked · 6 days off')

    dragInColumn(day('Wednesday'), y('10:00'), { via: [y('11:45')], hold: true })

    expect(dayTotal('Wednesday')).toBe('WednesdayPlanned: 2.00 h')
    expect(anaLine()).toBe('10.00 h / 40.00 h → −30.00 h · 2 days worked · 5 days off')
    expect(summaryAna()).toEqual(['10.00 h', '40.00 h', '−30.00 h', '2', '5'])
  })

  it('counts a merge once: painting the gap between two blocks adds only the gap', async () => {
    const { day, dayTotal, anaLine } = await setup()
    dragInColumn(day('Monday'), y('13:00'), { via: [y('14:45')], hold: true })
    expect(dayTotal('Monday')).toBe('MondayPlanned: 10.00 h')
    expect(anaLine()).toContain('10.00 h / 40.00 h → −30.00 h · 1 day worked')
  })

  it('follows a move of an existing block', async () => {
    const { day, block, dayTotal } = await setup()
    // Drag sh2 (15:00–19:00) up three hours: it overlaps sh1 and they merge into 09:00–16:00 (the overlap counts once).
    dragInColumn(day('Monday'), y('15:00'), { target: block('sh2'), via: [y('12:00')], hold: true })
    expect(dayTotal('Monday')).toBe('MondayPlanned: 7.00 h')
  })

  it('goes back to the cached values on Escape', async () => {
    const { backend, day, dayTotal, anaLine } = await setup()
    dragInColumn(day('Wednesday'), y('10:00'), { via: [y('11:45')], escape: true })
    expect(dayTotal('Wednesday')).toBe('WednesdayPlanned: 0.00 h')
    expect(anaLine()).toBe('8.00 h / 40.00 h → −32.00 h · 1 day worked · 6 days off')
    expect(backend.writes()).toEqual([])
  })

  it('keeps the values after the release, through the POST and the refetch', async () => {
    const { backend, db, day, dayTotal, anaLine } = await setup()
    dragInColumn(day('Wednesday'), y('10:00'), { via: [y('11:45')] })
    await waitFor(() => expect(dayTotal('Wednesday')).toBe('WednesdayPlanned: 2.00 h'))
    await waitFor(() => expect(backend.writes()).toEqual(['POST → 201']))
    await waitFor(() => expect(db.overviewRequests).toHaveLength(2))
    expect(dayTotal('Wednesday')).toBe('WednesdayPlanned: 2.00 h')
    expect(anaLine()).toBe('10.00 h / 40.00 h → −30.00 h · 2 days worked · 5 days off')
  })

  it('does not change the values for a preview that would be rejected (painted red)', async () => {
    const { backend, day, block, dayTotal, anaLine } = await setup()
    const release = backend.hold()
    dragInColumn(day('Monday'), y('09:00'), { target: block('sh1'), via: [y('10:00')] })
    await waitFor(() => expect(document.querySelector('[data-shift-id="sh1"]')).toHaveAttribute('aria-busy', 'true'))
    const optimistic = anaLine()
    const monday = dayTotal('Monday')

    // Painting next to the block being saved is refused (PENDING): red preview, nothing counted.
    dragInColumn(day('Monday'), y('13:00'), { via: [y('13:45')], hold: true })
    expect(day('Monday').querySelector('.border-dashed')).toHaveClass('border-red-500')
    expect(anaLine()).toBe(optimistic)
    expect(dayTotal('Monday')).toBe(monday)
    release()
  })

  it('reverts to the server values when the save fails and rolls back', async () => {
    const { backend, day, dayTotal, anaLine } = await setup({
      otherStore: [makeShift({ id: 'x1', assignmentId: 'a9', dayOfWeek: 3, startTime: '10:00', endTime: '14:00' })],
    })
    const release = backend.hold()
    dragInColumn(day('Wednesday'), y('12:00'), { via: [y('15:45')] })
    // Optimistic: the new shift (12:00–16:00) counts at once.
    await waitFor(() => expect(dayTotal('Wednesday')).toBe('WednesdayPlanned: 4.00 h'))
    expect(anaLine()).toContain('12.00 h / 40.00 h')

    release()
    expect(await screen.findByText(/in Centro/)).toBeInTheDocument()
    await waitFor(() => expect(dayTotal('Wednesday')).toBe('WednesdayPlanned: 0.00 h'))
    expect(anaLine()).toBe('8.00 h / 40.00 h → −32.00 h · 1 day worked · 6 days off')
  })
})
