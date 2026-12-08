import { screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { dragInColumn } from '../test/pointer'
import { renderWithProviders } from '../test/render'
import type { DayHours, Shift, WeeklyHours } from '../domain/types'
import type { DragPreview, GridLane } from './gridTypes'
import { WeekGrid, type WeekGridProps } from './WeekGrid'

// Axis: 10:00 (600) to 18:00 (1080); a cell is 15 min = 20 px, so the row of minute m starts at (m - 600) / 15 * 20.
const open: DayHours = { closed: false, opens: 600, closes: 1080 }
const schedule: WeeklyHours = { 1: open, 2: { closed: true }, 3: open, 4: open, 5: open, 6: open, 7: open }
const lanes: GridLane[] = [{ assignmentId: 'a1', name: 'Ana', color: '#b91c1c' }]
const y = (minute: number) => ((minute - 600) / 15) * 20 + 5 // middle of the cell

const monday = (): HTMLElement => screen.getByRole('group', { name: 'Monday' })
const handle = (role: string, shiftId = 's1') =>
  document.querySelector<HTMLElement>(`[data-drag-role="${role}"][data-shift-id="${shiftId}"]`) as HTMLElement

const s1: Shift = { id: 's1', assignmentId: 'a1', day: 1, start: 660, end: 780, version: 3 } // 11:00-13:00

function renderGrid(props: Partial<WeekGridProps> = {}) {
  const onIntent = vi.fn()
  const onPreviewChange = vi.fn<(preview: DragPreview) => void>()
  renderWithProviders(
    <WeekGrid
      schedule={schedule}
      shifts={[s1]}
      lanes={lanes}
      activeAssignmentId="a1"
      onIntent={onIntent}
      onPreviewChange={onPreviewChange}
      {...props}
    />,
  )
  return { onIntent, onPreviewChange }
}

describe('create (painting on the background)', () => {
  it('emits a create intent for the active assignment, snapped to cells', () => {
    const { onIntent } = renderGrid({ shifts: [] })
    dragInColumn(monday(), y(660), { via: [y(690), y(705)] })
    expect(onIntent).toHaveBeenCalledExactlyOnceWith({ kind: 'create', assignmentId: 'a1', day: 1, range: { start: 660, end: 720 } })
  })

  it('paints upwards from the anchor', () => {
    const { onIntent } = renderGrid({ shifts: [] })
    dragInColumn(monday(), y(720), { via: [y(690)] })
    expect(onIntent).toHaveBeenCalledWith(expect.objectContaining({ range: { start: 690, end: 735 } }))
  })

  it('creates a single cell on a click', () => {
    const { onIntent } = renderGrid({ shifts: [] })
    dragInColumn(monday(), y(900))
    expect(onIntent).toHaveBeenCalledWith(expect.objectContaining({ range: { start: 900, end: 915 } }))
  })

  it('clamps the range to the opening hours of the day', () => {
    const { onIntent } = renderGrid({ shifts: [] })
    dragInColumn(monday(), y(1050), { via: [y(1200)] })
    expect(onIntent).toHaveBeenLastCalledWith(expect.objectContaining({ range: { start: 1050, end: 1080 } }))
    dragInColumn(monday(), y(630), { via: [-500] })
    expect(onIntent).toHaveBeenLastCalledWith(expect.objectContaining({ range: { start: 600, end: 645 } }))
  })

  it('does not create without an active assignment', () => {
    const { onIntent } = renderGrid({ shifts: [], activeAssignmentId: null })
    dragInColumn(monday(), y(660), { via: [y(700)] })
    expect(onIntent).not.toHaveBeenCalled()
  })

  it('emits nothing on a closed day', () => {
    const { onIntent, onPreviewChange } = renderGrid({ shifts: [] })
    dragInColumn(screen.getByRole('group', { name: 'Tuesday' }), y(660), { via: [y(700)] })
    expect(onIntent).not.toHaveBeenCalled()
    expect(onPreviewChange).not.toHaveBeenCalled()
  })
})

describe('move', () => {
  const move = (deltaCells: number) => dragInColumn(monday(), 100, { target: handle('move'), via: [100 + deltaCells * 20] })

  it('emits an update with the shifted range, keeping the duration', () => {
    const { onIntent } = renderGrid()
    move(2)
    expect(onIntent).toHaveBeenCalledExactlyOnceWith({ kind: 'update', shiftId: 's1', range: { start: 690, end: 810 } })
  })

  it('clamps at the closing and at the opening time', () => {
    const { onIntent } = renderGrid()
    move(100)
    expect(onIntent).toHaveBeenLastCalledWith({ kind: 'update', shiftId: 's1', range: { start: 960, end: 1080 } })
    move(-100)
    expect(onIntent).toHaveBeenLastCalledWith({ kind: 'update', shiftId: 's1', range: { start: 600, end: 720 } })
  })

  it('emits nothing when the shift did not move', () => {
    const { onIntent } = renderGrid()
    move(0)
    expect(onIntent).not.toHaveBeenCalled()
  })
})

describe('resize', () => {
  it('moves the end, with a minimum of one cell', () => {
    const { onIntent } = renderGrid()
    dragInColumn(monday(), y(780), { target: handle('resize-end'), via: [y(840)] })
    expect(onIntent).toHaveBeenLastCalledWith({ kind: 'update', shiftId: 's1', range: { start: 660, end: 855 } })
    dragInColumn(monday(), y(780), { target: handle('resize-end'), via: [y(600)] })
    expect(onIntent).toHaveBeenLastCalledWith({ kind: 'update', shiftId: 's1', range: { start: 660, end: 675 } })
  })

  it('moves the start, with a minimum of one cell', () => {
    const { onIntent } = renderGrid()
    dragInColumn(monday(), y(660), { target: handle('resize-start'), via: [y(750)] })
    expect(onIntent).toHaveBeenLastCalledWith({ kind: 'update', shiftId: 's1', range: { start: 750, end: 780 } })
    dragInColumn(monday(), y(660), { target: handle('resize-start'), via: [y(1000)] })
    expect(onIntent).toHaveBeenLastCalledWith({ kind: 'update', shiftId: 's1', range: { start: 765, end: 780 } })
  })

  it('clamps to the opening hours', () => {
    const { onIntent } = renderGrid()
    dragInColumn(monday(), y(660), { target: handle('resize-start'), via: [-500] })
    expect(onIntent).toHaveBeenLastCalledWith({ kind: 'update', shiftId: 's1', range: { start: 600, end: 780 } })
    dragInColumn(monday(), y(780), { target: handle('resize-end'), via: [y(5000)] })
    expect(onIntent).toHaveBeenLastCalledWith({ kind: 'update', shiftId: 's1', range: { start: 660, end: 1080 } })
  })
})

describe('cancelling, preview and locking', () => {
  it('Escape cancels the drag and emits no intent', () => {
    const { onIntent, onPreviewChange } = renderGrid({ shifts: [] })
    dragInColumn(monday(), y(660), { via: [y(720)], escape: true })
    expect(onIntent).not.toHaveBeenCalled()
    expect(onPreviewChange).toHaveBeenLastCalledWith(null)
  })

  it('reports each distinct preview range and ends with null on drop', () => {
    const { onPreviewChange } = renderGrid({ shifts: [] })
    dragInColumn(monday(), y(660), { via: [y(665), y(690), y(690), y(720)] })
    const ranges = onPreviewChange.mock.calls.map(([preview]) => preview && [preview.range.start, preview.range.end])
    expect(ranges).toEqual([[660, 675], [660, 705], [660, 735], null])
    expect(onPreviewChange.mock.calls[0][0]).toMatchObject({ assignmentId: 'a1', day: 1, shiftId: undefined })
  })

  it('reports the shift being moved', () => {
    const { onPreviewChange } = renderGrid()
    dragInColumn(monday(), 100, { target: handle('move'), via: [140] })
    expect(onPreviewChange.mock.calls.at(-2)?.[0]).toMatchObject({ shiftId: 's1', range: { start: 690, end: 810 } })
    expect(onPreviewChange).toHaveBeenLastCalledWith(null)
  })

  it('does not report anything when no drag starts', () => {
    const { onPreviewChange } = renderGrid()
    expect(onPreviewChange).not.toHaveBeenCalled()
  })

  it('cancels the drop when the preview is not valid, and shows it in red', () => {
    const validatePreview = vi.fn(() => false)
    const { onIntent } = renderGrid({ shifts: [], validatePreview })
    dragInColumn(monday(), y(660), { via: [y(720)], hold: true })
    expect(monday().querySelector('.border-red-500')).not.toBeNull()
    dragInColumn(monday(), y(660), { via: [y(720)] })
    expect(onIntent).not.toHaveBeenCalled()
  })

  it('does not drag a pending shift, nor paint under it', () => {
    const { onIntent, onPreviewChange } = renderGrid({ pendingShiftIds: new Set(['s1']) })
    const block = document.querySelector<HTMLElement>('[data-shift-id="s1"]') as HTMLElement
    expect(block).toHaveAttribute('aria-busy', 'true')
    expect(handle('move')).toBeNull()
    dragInColumn(monday(), 100, { target: block, via: [140] })
    expect(onIntent).not.toHaveBeenCalled()
    expect(onPreviewChange).not.toHaveBeenCalled()
  })

  it('ignores the pointer when read-only', () => {
    const { onIntent, onPreviewChange } = renderGrid({ readOnly: true })
    dragInColumn(monday(), y(900), { via: [y(960)] })
    expect(onIntent).not.toHaveBeenCalled()
    expect(onPreviewChange).not.toHaveBeenCalled()
  })

  it('ignores the pointer when there is no intent handler', () => {
    const { onPreviewChange } = renderGrid({ onIntent: undefined })
    dragInColumn(monday(), y(900), { via: [y(960)] })
    expect(onPreviewChange).not.toHaveBeenCalled()
  })
})
