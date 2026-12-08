// Turns what the user did on the grid (an `EditIntent`) into the requests that persist it, plus the shift list
// the UI shows optimistically while they run. Pure: no React, no HTTP.
//
// The backend REJECTS overlapping shifts of the same employee (409 SHIFT_OVERLAP, across all stores of the ISO
// week); it never merges. The client keeps the MVP behaviour instead (user decision): a range that touches or
// overlaps shifts of the same assignment and day is merged with them through `planShiftMerge`:
//   - the survivor (the edited shift, or the earliest touched shift when creating) is PUT with the merged range;
//   - the absorbed shifts are DELETEd;
//   - with nothing to merge, a create is a POST.
//
// ORDER MATTERS: every DELETE of an absorbed shift comes FIRST, then the PUT/POST of the survivor. While an
// absorbed shift still exists on the server, the merged range overlaps it and the PUT/POST would get 409
// SHIFT_OVERLAP. The ops are run sequentially in exactly the order of `ops`.
import type { DragPreview, EditIntent } from '../components/gridTypes'
import { clipToStore, planShiftMerge, validateShift } from './shifts'
import type { DayOfWeek, Shift, TimeRange, WeeklyHours } from './types'
import type { WeekPlan } from './weekPlan'

/** One request, in the order it must reach the server. `version` goes into `If-Match`. */
export type ShiftOp =
  | { op: 'delete'; id: string; version: number }
  | { op: 'put'; id: string; version: number; day: DayOfWeek; range: TimeRange }
  | { op: 'post'; tempId: string; assignmentId: string; day: DayOfWeek; range: TimeRange }

/** Why an intent cannot be applied. The grid cancels the drop; nothing is sent. */
export type EditRejection =
  | 'WEEK_CLOSED' // the week is closed: read-only
  | 'NOT_FOUND' // the shift to move, resize or delete is not in the plan (any more)
  | 'INVALID_RANGE' // not on the 15-minute grid, empty or past 23:45
  | 'CLOSED_DAY' // the store is closed that day
  | 'OUTSIDE_HOURS' // the range lies completely outside the opening hours
  | 'PENDING' // it touches a shift whose request is still in flight

export type PlannedEdit = {
  status: 'ok'
  /** Requests in execution order: DELETEs first, then the survivor's PUT or the POST. */
  ops: ShiftOp[]
  /** The shift list once every op succeeded (optimistic state). */
  next: Shift[]
  /** Every shift id this edit reads or writes (survivor, absorbed, deleted, temporary): locked while it runs. */
  touchedIds: string[]
  assignmentId: string
  day: DayOfWeek
}

export type EditPlanResult = { status: 'rejected'; reason: EditRejection } | { status: 'noop' } | PlannedEdit

export type PlanEditOptions = {
  /** Ids of shifts with a request in flight; an edit touching any of them is rejected with `PENDING`. */
  pendingIds?: ReadonlySet<string>
  /** Temporary id of a shift to be created (default `tmp-<uuid>`); replaced by the server id after the POST. */
  newId?: () => string
}

export const TEMP_ID_PREFIX = 'tmp-'

/** Version of a shift that exists only on the client (created optimistically, POST still in flight). */
export const UNSAVED_VERSION = -1

const defaultNewId = () => `${TEMP_ID_PREFIX}${crypto.randomUUID()}`

/**
 * Plans an edit against the current week plan (the cache, which already includes earlier optimistic edits).
 *
 * Guards: the week must be open; the range must be on the grid (`validateShift`); it is clipped to the day's
 * opening hours (as the grid and the MVP reducer do) and rejected when the day is closed or nothing is left; a
 * move or resize keeps the shift's day (no cross-day edits); shifts of other assignments are never touched.
 * After the merge no two shifts of the assignment and day touch or overlap.
 */
export function planEdit(
  plan: Pick<WeekPlan, 'shifts' | 'schedule' | 'closed'>,
  intent: EditIntent,
  { pendingIds = new Set(), newId = defaultNewId }: PlanEditOptions = {},
): EditPlanResult {
  if (plan.closed) return rejected('WEEK_CLOSED')
  const isPending = (shift: Shift) => pendingIds.has(shift.id) || shift.version < 0

  if (intent.kind === 'delete') {
    const shift = plan.shifts.find((s) => s.id === intent.shiftId)
    if (!shift) return rejected('NOT_FOUND')
    if (isPending(shift)) return rejected('PENDING')
    const ops: ShiftOp[] = [{ op: 'delete', id: shift.id, version: shift.version }]
    return ok(plan.shifts, ops, [shift.id], shift.assignmentId, shift.day)
  }

  const existing = intent.kind === 'update' ? plan.shifts.find((s) => s.id === intent.shiftId) : undefined
  if (intent.kind === 'update' && !existing) return rejected('NOT_FOUND')
  const assignmentId = existing?.assignmentId ?? (intent.kind === 'create' ? intent.assignmentId : '')
  const day = existing?.day ?? (intent.kind === 'create' ? intent.day : 1)

  const range = checkRange(intent.range, plan.schedule, day)
  if (typeof range === 'string') return rejected(range)

  const sameAssignmentDay = plan.shifts.filter((s) => s.assignmentId === assignmentId && s.day === day)
  const merge = planShiftMerge(sameAssignmentDay, existing ? { id: existing.id, ...range } : range)
  const byId = new Map(sameAssignmentDay.map((s) => [s.id, s]))
  const absorbed = merge.absorbedIds.map((id) => byId.get(id) as Shift)
  const survivor = merge.survivorId === null ? undefined : (byId.get(merge.survivorId) as Shift)

  if ((survivor && isPending(survivor)) || absorbed.some(isPending)) return rejected('PENDING')

  const unchanged = survivor && survivor.start === merge.range.start && survivor.end === merge.range.end
  if (unchanged && absorbed.length === 0) return { status: 'noop' }

  // DELETE-first: see the comment at the top of this file.
  const ops: ShiftOp[] = absorbed.map((s) => ({ op: 'delete', id: s.id, version: s.version }))
  const touchedIds = absorbed.map((s) => s.id)
  if (survivor) {
    ops.push({ op: 'put', id: survivor.id, version: survivor.version, day, range: merge.range })
    touchedIds.unshift(survivor.id)
  } else {
    const tempId = newId()
    ops.push({ op: 'post', tempId, assignmentId, day, range: merge.range })
    touchedIds.unshift(tempId)
  }
  return ok(plan.shifts, ops, touchedIds, assignmentId, day)
}

/**
 * Applies ops to a shift list as if they had all succeeded: DELETE removes, PUT sets the day and range (the
 * version stays until the response brings the new one), POST appends a temporary shift with `UNSAVED_VERSION`.
 */
export function applyOps(shifts: Shift[], ops: ShiftOp[]): Shift[] {
  let result = shifts
  for (const op of ops) {
    if (op.op === 'delete') result = result.filter((s) => s.id !== op.id)
    else if (op.op === 'put') result = result.map((s) => (s.id === op.id ? { ...s, day: op.day, ...op.range } : s))
    else {
      const created: Shift = { id: op.tempId, assignmentId: op.assignmentId, day: op.day, ...op.range, version: UNSAVED_VERSION }
      result = [...result, created]
    }
  }
  return result
}

/**
 * The shifts as they would look if the dragged preview were dropped now (merges included), for live stats.
 * A preview that would be rejected (or changes nothing) leaves the shifts as they are.
 */
export function applyPreview(plan: Pick<WeekPlan, 'shifts' | 'schedule' | 'closed'>, preview: DragPreview): Shift[] {
  if (!preview) return plan.shifts
  const intent: EditIntent = preview.shiftId
    ? { kind: 'update', shiftId: preview.shiftId, range: preview.range }
    : { kind: 'create', assignmentId: preview.assignmentId, day: preview.day, range: preview.range }
  const result = planEdit(plan, intent, { newId: () => `${TEMP_ID_PREFIX}preview` })
  return result.status === 'ok' ? result.next : plan.shifts
}

function checkRange(range: TimeRange, schedule: WeeklyHours, day: DayOfWeek): TimeRange | EditRejection {
  if (!validateShift(range)) return 'INVALID_RANGE'
  const hours = schedule[day]
  if (hours.closed) return 'CLOSED_DAY'
  return clipToStore(range, hours) ?? 'OUTSIDE_HOURS'
}

function rejected(reason: EditRejection): EditPlanResult {
  return { status: 'rejected', reason }
}

function ok(shifts: Shift[], ops: ShiftOp[], touchedIds: string[], assignmentId: string, day: DayOfWeek): PlannedEdit {
  return { status: 'ok', ops, next: applyOps(shifts, ops), touchedIds, assignmentId, day }
}
