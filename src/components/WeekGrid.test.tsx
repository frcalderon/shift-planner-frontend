import { fireEvent, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../test/render'
import type { DayHours, Shift, WeeklyHours } from '../domain/types'
import type { GridLane } from './gridTypes'
import { WeekGrid, type WeekGridProps } from './WeekGrid'

const open: DayHours = { closed: false, opens: 600, closes: 1080 }
const closed: DayHours = { closed: true }
const week = (overrides: Partial<WeeklyHours> = {}): WeeklyHours => ({ 1: open, 2: open, 3: open, 4: open, 5: open, 6: open, 7: open, ...overrides })

const lanes: GridLane[] = [
  { assignmentId: 'a1', name: 'Ana', color: '#b91c1c' },
  { assignmentId: 'a2', name: 'Ben', color: '#1d4ed8' },
]

const shift = (overrides: Partial<Shift> & Pick<Shift, 'id' | 'assignmentId'>): Shift => ({
  day: 1,
  start: 660,
  end: 780,
  version: 0,
  ...overrides,
})

function renderGrid(props: Partial<WeekGridProps> = {}) {
  return renderWithProviders(<WeekGrid schedule={week()} shifts={[]} lanes={lanes} activeAssignmentId="a1" {...props} />)
}

describe('WeekGrid', () => {
  it('ignores closed days when computing the time axis', () => {
    // Open days 10:00-18:00; the closed day carries no hours, so it cannot widen the axis.
    renderGrid({ schedule: week({ 2: closed }) })
    expect(screen.getByText('10:00')).toBeInTheDocument()
    expect(screen.getByText('17:00')).toBeInTheDocument()
    expect(screen.queryByText('09:00')).not.toBeInTheDocument()
    expect(screen.queryByText('18:00')).not.toBeInTheDocument()
    expect(screen.getAllByText('Closed')).toHaveLength(1)
  })

  it('falls back to a default axis when every day is closed', () => {
    renderGrid({ schedule: week({ 1: closed, 2: closed, 3: closed, 4: closed, 5: closed, 6: closed, 7: closed }) })
    expect(screen.getAllByText('Closed')).toHaveLength(7)
    expect(screen.getByText('10:00')).toBeInTheDocument()
  })

  it('widens the axis to the earliest opening and the latest closing', () => {
    renderGrid({ schedule: week({ 6: { closed: false, opens: 540, closes: 1200 } }) })
    expect(screen.getByText('09:00')).toBeInTheDocument()
    expect(screen.getByText('19:00')).toBeInTheDocument()
  })

  it('marks closed days as disabled', () => {
    renderGrid({ schedule: week({ 2: closed }) })
    expect(screen.getByRole('group', { name: 'Tuesday' })).toHaveAttribute('aria-disabled', 'true')
    expect(screen.getByRole('group', { name: 'Monday' })).not.toHaveAttribute('aria-disabled')
  })

  it('renders the shifts of every lane on their day, with the colour of their lane', () => {
    renderGrid({
      shifts: [
        shift({ id: 's1', assignmentId: 'a1', day: 1 }),
        shift({ id: 's2', assignmentId: 'a2', day: 3, start: 720, end: 840 }),
      ],
    })
    const monday = screen.getByRole('group', { name: 'Monday' })
    expect(within(monday).getByText('Ana')).toBeInTheDocument()
    expect(within(monday).getByText(/11:00 – 13:00/)).toBeInTheDocument()
    expect(within(monday).queryByText('Ben')).not.toBeInTheDocument()
    const wednesday = screen.getByRole('group', { name: 'Wednesday' })
    expect(within(wednesday).getByText('Ben')).toBeInTheDocument()
    expect(wednesday.querySelector('[data-shift-id="s2"]')).toHaveStyle({ backgroundColor: '#1d4ed8' })
  })

  it('does not render shifts of an unknown lane', () => {
    renderGrid({ shifts: [shift({ id: 's1', assignmentId: 'ghost' })] })
    expect(document.querySelector('[data-shift-id="s1"]')).toBeNull()
  })

  it('shows the lanes as a legend and the per-day header slot', () => {
    renderGrid({ dayHeaderExtra: (day) => <span>{`extra-${day}`}</span> })
    expect(screen.getAllByText('Ana')).toHaveLength(1)
    expect(screen.getByText('Ben')).toBeInTheDocument()
    expect(screen.getByText('extra-1')).toBeInTheDocument()
    expect(screen.getByText('extra-7')).toBeInTheDocument()
  })

  it('has no delete buttons and no handles when read-only', () => {
    renderGrid({ shifts: [shift({ id: 's1', assignmentId: 'a1' })], onIntent: vi.fn(), readOnly: true })
    expect(screen.queryByRole('button', { name: /Delete shift/ })).not.toBeInTheDocument()
    expect(document.querySelector('[data-drag-role]')).toBeNull()
  })

  it('has no delete buttons without an intent handler', () => {
    renderGrid({ shifts: [shift({ id: 's1', assignmentId: 'a1' })] })
    expect(screen.queryByRole('button', { name: /Delete shift/ })).not.toBeInTheDocument()
  })

  it('emits a delete intent from the X button', () => {
    const onIntent = vi.fn()
    renderGrid({ shifts: [shift({ id: 's1', assignmentId: 'a1' })], onIntent })
    fireEvent.click(screen.getByRole('button', { name: 'Delete shift for Ana' }))
    expect(onIntent).toHaveBeenCalledWith({ kind: 'delete', shiftId: 's1' })
  })
})
