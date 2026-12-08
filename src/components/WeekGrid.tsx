import { useMemo, type ReactNode } from 'react'
import { formatTime, generateCells } from '../domain/time'
import { DAYS_OF_WEEK, DAY_NAME } from '../domain/types'
import type { DayOfWeek, Shift, WeeklyHours } from '../domain/types'
import { DayColumn } from './DayColumn'
import type { DragPreview, EditIntent, GridLane } from './gridTypes'

const CELL_HEIGHT = 20 // px per 15-min cell
const STEP = 15 // minutes per cell

export type WeekGridProps = {
  /** Effective opening hours per day: closed days are disabled and the axis follows the opens and closes. */
  schedule: WeeklyHours
  /** Shifts of every lane, flattened. */
  shifts: Shift[]
  lanes: GridLane[]
  /** Painting creates shifts for this assignment. */
  activeAssignmentId: string | null
  /** No edits: pointer handlers are off and the delete buttons are hidden. Also implied by a missing `onIntent`. */
  readOnly?: boolean
  /** Shifts with a write in flight: shown as saving and not draggable. */
  pendingShiftIds?: ReadonlySet<string>
  onIntent?: (intent: EditIntent) => void
  onPreviewChange?: (preview: DragPreview) => void
  /** Extra content under each day name (for instance that day's hours). */
  dayHeaderExtra?: (day: DayOfWeek) => ReactNode
  /** False turns the preview red and cancels the drop. */
  validatePreview?: (preview: NonNullable<DragPreview>) => boolean
  /** A drop was cancelled because `validatePreview` refused it. */
  onDropRejected?: (preview: NonNullable<DragPreview>) => void
}

/**
 * The week grid, controlled by its owner: it renders what it is given and reports what the user wants to
 * change as `EditIntent`s (it never edits data itself).
 */
export function WeekGrid({
  schedule,
  shifts,
  lanes,
  activeAssignmentId,
  readOnly = false,
  pendingShiftIds,
  onIntent,
  onPreviewChange,
  dayHeaderExtra,
  validatePreview,
  onDropRejected,
}: WeekGridProps) {
  // Time axis shared by the 7 columns: from the week's earliest opening to
  // its latest closing (closed days are ignored), so every day lines up.
  const { minOpen, maxClose } = useMemo(() => {
    const opens: number[] = []
    const closes: number[] = []
    for (const day of DAYS_OF_WEEK) {
      const hours = schedule[day]
      if (hours.closed) continue
      opens.push(hours.opens)
      closes.push(hours.closes)
    }

    // Every day closed: fall back to the default range so the grid still renders.
    if (opens.length === 0) return { minOpen: 570, maxClose: 1260 }

    return {
      minOpen: Math.min(...opens),
      maxClose: Math.max(...closes),
    }
  }, [schedule])

  const globalCells = useMemo(() => generateCells(minOpen, maxClose, STEP), [minOpen, maxClose])

  const shiftsByDay = useMemo(() => {
    const byDay = new Map<DayOfWeek, Shift[]>(DAYS_OF_WEEK.map((day) => [day, []]))
    for (const shift of shifts) byDay.get(shift.day)?.push(shift)
    return byDay
  }, [shifts])

  const totalHeight = globalCells.length * CELL_HEIGHT

  return (
    <section className="overflow-x-auto rounded-lg border border-slate-200 bg-white p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-sm font-semibold text-slate-700">
          Weekly schedule
        </h2>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
          {lanes.map((lane) => (
            <div key={lane.assignmentId} className="flex items-center gap-1.5">
              <span
                className="h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: lane.color }}
                aria-hidden
              />
              <span>{lane.name}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="grid min-w-[900px] grid-cols-[56px_repeat(7,minmax(0,1fr))]">
        <div />

        {DAYS_OF_WEEK.map((day) => (
          <div
            key={day}
            className="pb-1 text-center text-xs font-medium text-slate-500"
          >
            {DAY_NAME[day]}
            {dayHeaderExtra?.(day)}
          </div>
        ))}

        <div className="relative" style={{ height: totalHeight }}>
          {globalCells.map((minute) =>
            minute % 60 === 0 ? (
              <div
                key={minute}
                className="absolute right-0 -translate-y-1/2 pr-2 text-[10px] text-slate-400"
                style={{
                  top: ((minute - minOpen) / STEP) * CELL_HEIGHT,
                }}
              >
                {formatTime(minute)}
              </div>
            ) : null,
          )}
        </div>

        {DAYS_OF_WEEK.map((day) => (
          <DayColumn
            key={day}
            day={day}
            hours={schedule[day]}
            shifts={shiftsByDay.get(day) ?? []}
            lanes={lanes}
            activeAssignmentId={activeAssignmentId}
            minOpen={minOpen}
            step={STEP}
            cellHeight={CELL_HEIGHT}
            rows={globalCells.length}
            readOnly={readOnly}
            pendingShiftIds={pendingShiftIds}
            onIntent={onIntent}
            onPreviewChange={onPreviewChange}
            validatePreview={validatePreview}
            onDropRejected={onDropRejected}
          />
        ))}
      </div>
    </section>
  )
}
