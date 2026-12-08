// The edit types are domain types (src/domain/editIntent.ts): the domain plans edits without knowing the grid.
export type { DragPreview, EditIntent } from '../domain/editIntent'

/** One row of the legend and the owner of a colour: the grid shows the shifts of every lane. */
export type GridLane = { assignmentId: string; name: string; color: string }
