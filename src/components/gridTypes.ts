import type { DayOfWeek, TimeRange } from '../domain/types'

/** What the user asked the controlled grid to change. The owner of the data decides what to do with it. */
export type EditIntent =
  | { kind: 'create'; assignmentId: string; day: DayOfWeek; range: TimeRange }
  | { kind: 'update'; shiftId: string; range: TimeRange } // move or resize, always within the same day
  | { kind: 'delete'; shiftId: string }

/** The range being dragged, reported while the pointer moves; `null` when the drag ends or is cancelled. */
export type DragPreview = { assignmentId: string; day: DayOfWeek; shiftId?: string; range: TimeRange } | null

/** One row of the legend and the owner of a colour: the grid shows the shifts of every lane. */
export type GridLane = { assignmentId: string; name: string; color: string }
