import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { axeViolations } from '../../../test/axe'
import { routes } from '../../../app/routes'
import { dragInColumn } from '../../../test/pointer'
import { composeWrappers, withAuth, withConfirm, withQuery, withToasts } from '../../../test/render'
import { server } from '../../../test/server'
import { FakeWeekDb } from '../test/fakeWeekDb'
import { ANA, defaultAssignments, makeAssignment, makeShift, makeStore } from '../test/fixtures'
import { overviewHandlers } from '../test/overviewHandlers'
import { StrictShiftBackend, type FakeWeekEntry } from '../test/shiftHandlers'

vi.mock('../../../auth/keycloak', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../auth/keycloak')>()),
  getAccessToken: async () => 'test-token',
}))

// Grid geometry: the axis starts at 09:00 (earliest opening) and every 15-minute cell is 20 px high.
const y = (time: string) => ((Number(time.slice(0, 2)) * 60 + Number(time.slice(3)) - 540) / 15) * 20 + 10

/**
 * The routed planner page against the strict fake backend. Store s1, 2026-W50: Ana has sh1 Mon 09:00–13:00 and
 * sh2 Mon 15:00–19:00, Ben has sh3 Tue 10:00–14:00 (fixtures). `otherStore` gives Ana shifts in store s2 too.
 */
async function setup({ closed = false, otherStore }: { closed?: boolean; otherStore?: ReturnType<typeof makeShift>[] } = {}) {
  const db = new FakeWeekDb()
  const weeks: FakeWeekEntry[] = [{ storeId: 's1', year: 2026, week: 50, plan: { assignments: defaultAssignments(), closed } }]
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
  const view = render(
    <Wrapper>
      <RouterProvider router={router} />
    </Wrapper>,
  )
  await screen.findByRole('region', { name: 'Assigned employees' })
  const day = (name: string) => screen.getByRole('group', { name })
  const block = (id: string) => document.querySelector<HTMLElement>(`[data-shift-id="${id}"][data-drag-role]`)!
  return { db, backend, view, day, block }
}

describe('editing shifts on the planner grid', () => {
  it('paints a shift: POST, then the block persists after the refetch', async () => {
    const { backend, db, day } = await setup()
    dragInColumn(day('Wednesday'), y('10:00'), { via: [y('11:45')] })

    expect(await within(day('Wednesday')).findByText(/10:00 – 12:00/)).toBeInTheDocument()
    await waitFor(() => expect(backend.writes()).toEqual(['POST → 201']))
    await waitFor(() => expect(db.overviewRequests).toHaveLength(2))
    expect(within(day('Wednesday')).getByText(/10:00 – 12:00/)).toBeInTheDocument()
    expect(backend.shiftsOf('s1').find((s) => s.dayOfWeek === 3)).toMatchObject({ startTime: '10:00', endTime: '12:00' })
  })

  it('builds a split shift that survives a remount with data only from the server', async () => {
    const { backend, day, view } = await setup()
    dragInColumn(day('Thursday'), y('09:00'), { via: [y('12:45')] })
    await waitFor(() => expect(backend.writes()).toEqual(['POST → 201']))
    dragInColumn(day('Thursday'), y('16:00'), { via: [y('19:45')] })
    await waitFor(() => expect(backend.writes()).toEqual(['POST → 201', 'POST → 201']))

    // A fresh tree and query client: nothing comes from the previous cache (a stand-in for a reload).
    view.unmount()
    const router = createMemoryRouter(routes, { initialEntries: ['/stores/s1/weeks/2026/50'] })
    const Wrapper = composeWrappers([withAuth(), withToasts, withConfirm, withQuery()])
    render(
      <Wrapper>
        <RouterProvider router={router} />
      </Wrapper>,
    )
    const thursday = await screen.findByRole('group', { name: 'Thursday' })
    expect(within(thursday).getByText(/09:00 – 13:00/)).toBeInTheDocument()
    expect(within(thursday).getByText(/16:00 – 20:00/)).toBeInTheDocument()
  })

  it('painting between two shifts merges them: DELETE the absorbed shift, then PUT the survivor', async () => {
    const { backend, day } = await setup()
    dragInColumn(day('Monday'), y('13:00'), { via: [y('14:45')] })

    expect(await within(day('Monday')).findByText(/09:00 – 19:00/)).toBeInTheDocument()
    await waitFor(() => expect(backend.writes()).toEqual(['DELETE sh2 @0 → 204', 'PUT sh1 @0 → 200']))
    expect(within(day('Monday')).getAllByText('Ana Lopez')).toHaveLength(1)
  })

  it('moving a block onto a neighbour merges them (same day only)', async () => {
    const { backend, day, block } = await setup()
    // Drag sh2 (15:00–19:00) up by two hours: it now starts where sh1 ends.
    dragInColumn(day('Monday'), y('15:00'), { target: block('sh2'), via: [y('13:00')] })
    await waitFor(() => expect(backend.writes()).toEqual(['DELETE sh1 @0 → 204', 'PUT sh2 @0 → 200']))
    expect(await within(day('Monday')).findByText(/09:00 – 17:00/)).toBeInTheDocument()
  })

  it('works with touch like with a mouse', async () => {
    const { backend, day } = await setup()
    dragInColumn(day('Friday'), y('12:00'), { via: [y('13:45')], pointerType: 'touch' })
    await waitFor(() => expect(backend.writes()).toEqual(['POST → 201']))
    expect(day('Friday').className).toContain('touch-none')
  })

  it('asks before deleting: Cancel sends nothing, Delete sends the DELETE', async () => {
    const user = userEvent.setup()
    const { backend, day } = await setup()
    const tuesday = day('Tuesday')

    await user.click(within(tuesday).getByRole('button', { name: 'Delete shift for Ben Ortiz' }))
    const dialog = await screen.findByRole('alertdialog', { name: 'Delete shift' })
    expect(dialog).toHaveTextContent("Delete Ben Ortiz's shift on Tuesday 10:00–14:00?")
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(backend.writes()).toEqual([])
    expect(within(tuesday).getByText('Ben Ortiz')).toBeInTheDocument()

    await user.click(within(tuesday).getByRole('button', { name: 'Delete shift for Ben Ortiz' }))
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(backend.writes()).toEqual(['DELETE sh3 @0 → 204']))
    await waitFor(() => expect(within(tuesday).queryByText('Ben Ortiz')).not.toBeInTheDocument())
  })

  it('a cross-store overlap snaps the block back and explains which shift is in the way', async () => {
    const { backend, day } = await setup({
      otherStore: [makeShift({ id: 'x1', assignmentId: 'a9', dayOfWeek: 3, startTime: '10:00', endTime: '14:00' })],
    })
    dragInColumn(day('Wednesday'), y('12:00'), { via: [y('15:45')] })

    expect(
      await screen.findByText('Ana Lopez already has a shift on Wednesday 10:00–14:00 in Centro.'),
    ).toBeInTheDocument()
    expect(backend.writes()).toEqual(['POST → 409'])
    await waitFor(() => expect(within(day('Wednesday')).queryByText('Ana Lopez')).not.toBeInTheDocument())
  })

  it('locks a block while its request is in flight', async () => {
    const { backend, day, block } = await setup()
    const release = backend.hold()
    dragInColumn(day('Monday'), y('09:00'), { target: block('sh1'), via: [y('10:00')] })

    const saving = await waitFor(() => {
      const element = document.querySelector('[data-shift-id="sh1"]')
      expect(element).toHaveAttribute('aria-busy', 'true')
      return element as HTMLElement
    })
    expect(saving).not.toHaveAttribute('data-drag-role')
    expect(within(saving).queryByRole('button', { name: /Delete shift/ })).not.toBeInTheDocument()

    // Painting a range that would merge with the saving block turns the preview red, and the drop sends nothing.
    dragInColumn(day('Monday'), y('13:00'), { via: [y('13:45')], hold: true })
    expect(day('Monday').querySelector('.border-dashed')).toHaveClass('border-red-500')
    dragInColumn(day('Monday'), y('13:00'), { via: [y('13:45')] })
    // The cancelled drop is explained (toasts live in a polite aria-live region).
    expect(await screen.findByText('Saving, try again in a moment.')).toBeInTheDocument()

    release()
    await waitFor(() => expect(document.querySelector('[data-shift-id="sh1"]')).not.toHaveAttribute('aria-busy'))
    expect(backend.writes()).toEqual(['PUT sh1 @0 → 200'])
  })

  it('a closed week is read-only: no delete buttons and painting sends nothing', async () => {
    const { backend, day } = await setup({ closed: true })
    expect(screen.getByText(/Week closed/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Delete shift/ })).not.toBeInTheDocument()
    dragInColumn(day('Wednesday'), y('10:00'), { via: [y('11:45')] })
    expect(backend.log).toEqual([])
    expect(within(day('Wednesday')).queryByText('Ana Lopez')).not.toBeInTheDocument()
  })

  it('paints for the selected employee', async () => {
    const user = userEvent.setup()
    const { backend, day } = await setup()
    await user.click(screen.getByRole('button', { name: 'Ben Ortiz' }))
    dragInColumn(day('Wednesday'), y('10:00'), { via: [y('10:45')] })
    await waitFor(() => expect(backend.writes()).toEqual(['POST → 201']))
    expect(backend.shiftsOf('s1').find((s) => s.dayOfWeek === 3)).toMatchObject({ assignmentId: 'a2' })
    expect(backend.shiftsOf('s1').filter((s) => s.assignmentId === ANA)).toHaveLength(2)
  })
  describe('keyboard', () => {
    it('Delete asks for confirmation, then sends the DELETE', async () => {
      const user = userEvent.setup()
      const { backend, day } = await setup()
      within(day('Tuesday')).getByRole('group', { name: 'Ben Ortiz · Tue 10:00–14:00 · 4.00 h' }).focus()
      await user.keyboard('{Delete}')
      const dialog = await screen.findByRole('alertdialog', { name: 'Delete shift' })
      expect(backend.writes()).toEqual([])
      await user.click(within(dialog).getByRole('button', { name: 'Delete' }))
      await waitFor(() => expect(backend.writes()).toEqual(['DELETE sh3 @0 → 204']))
      expect(within(day('Tuesday')).queryByText('Ben Ortiz')).not.toBeInTheDocument()
    })

    it('after a confirmed Delete focus moves to the neighbouring block, or to the day column', async () => {
      const user = userEvent.setup()
      const { day } = await setup()
      within(day('Monday')).getByRole('group', { name: 'Ana Lopez · Mon 09:00–13:00 · 4.00 h' }).focus()
      await user.keyboard('{Delete}')
      await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Delete' }))
      await waitFor(() =>
        expect(within(day('Monday')).getByRole('group', { name: /Ana Lopez · Mon 15:00–19:00/ })).toHaveFocus(),
      )

      within(day('Tuesday')).getByRole('group', { name: 'Ben Ortiz · Tue 10:00–14:00 · 4.00 h' }).focus()
      await user.keyboard('{Delete}')
      await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Delete' }))
      await waitFor(() => expect(day('Tuesday')).toHaveFocus())
    })

    it('arrows move and resize through the same PUT path', async () => {
      const user = userEvent.setup()
      const { backend, day } = await setup()
      within(day('Tuesday')).getByRole('group', { name: 'Ben Ortiz · Tue 10:00–14:00 · 4.00 h' }).focus()
      await user.keyboard('{ArrowDown}')
      expect(await within(day('Tuesday')).findByText(/10:15 – 14:15/)).toBeInTheDocument()
      await waitFor(() => expect(backend.writes()).toEqual(['PUT sh3 @0 → 200']))
      expect(backend.shiftsOf('s1').find((s) => s.id === 'sh3')).toMatchObject({ startTime: '10:15', endTime: '14:15' })
    })

    it('Enter on an empty cell creates a one-hour shift (POST)', async () => {
      const user = userEvent.setup()
      const { backend, day } = await setup()
      day('Wednesday').focus()
      await user.keyboard('{ArrowDown}{Enter}')
      expect(await within(day('Wednesday')).findByText(/09:15 – 10:15/)).toBeInTheDocument()
      await waitFor(() => expect(backend.writes()).toEqual(['POST → 201']))
    })

    it('has no focusable columns or shift commands in a closed week', async () => {
      const { day } = await setup({ closed: true })
      expect(day('Wednesday')).not.toHaveAttribute('tabindex')
    })
  })

  it('has no detectable accessibility violations (axe smoke)', async () => {
    await setup()
    expect(await axeViolations()).toEqual([])
  })
})
