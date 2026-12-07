import { GRID_MINUTES, MAX_TIME } from './time'
import type { DayHours, Minutes, Shift, TimeRange, WeeklyHours } from './types'

/** True for an integer number of minutes that is a multiple of the 15-minute grid. */
export function isOnGrid(minutes: Minutes): boolean {
  return Number.isInteger(minutes) && minutes % GRID_MINUTES === 0
}

/** Snaps to the nearest 15-minute mark. */
export function snapToGrid(minutes: Minutes): Minutes {
  return Math.round(minutes / GRID_MINUTES) * GRID_MINUTES
}

/**
 * A shift range is valid if both ends are on the 15-minute grid and
 * 0 <= start < end <= 23:45 (a shift cannot reach 24:00).
 */
export function validateShift(range: TimeRange): boolean {
  return (
    isOnGrid(range.start) &&
    isOnGrid(range.end) &&
    range.start >= 0 &&
    range.start < range.end &&
    range.end <= MAX_TIME
  )
}

/**
 * A closed day is always valid. An open day needs grid times,
 * opens < closes and closes <= 23:45.
 */
export function validateDayHours(hours: DayHours): boolean {
  if (hours.closed) return true
  return validateShift({ start: hours.opens, end: hours.closes })
}

/** Half-open overlap: [540, 600) and [600, 660) do not overlap. */
export function overlaps(a: TimeRange, b: TimeRange): boolean {
  return a.start < b.end && b.start < a.end
}

/** Merge criterion: overlapping or touching ranges (one's end equals the other's start). */
export function touchesOrOverlaps(a: TimeRange, b: TimeRange): boolean {
  return a.start <= b.end && b.start <= a.end
}

/** True when the range lies completely inside the day's opening hours. */
export function fitsWithin(range: TimeRange, hours: DayHours): boolean {
  if (hours.closed) return false
  return range.start >= hours.opens && range.end <= hours.closes
}

/**
 * Clips a [start, end) range to the store's opening hours for that day.
 * Returns `null` if the day is closed or if the range falls completely
 * outside the opening hours.
 */
export function clipToStore(
  range: TimeRange,
  hours: DayHours,
): TimeRange | null {
  if (hours.closed) return null
  const start = Math.max(range.start, hours.opens)
  const end = Math.min(range.end, hours.closes)
  if (start >= end) return null
  return { start, end }
}

/**
 * Merges overlapping or contiguous shifts (one's end matches the next one's
 * start). All shifts received are assumed to belong to the same worker and
 * the same day. The shift resulting from each merge keeps the id of the
 * first of its source shifts.
 */
export function mergeShifts(shifts: Shift[]): Shift[] {
  if (shifts.length <= 1) return shifts.map((shift) => ({ ...shift }))

  const sorted = [...shifts].sort((a, b) => a.start - b.start)
  const result: Shift[] = [{ ...sorted[0] }]

  for (let i = 1; i < sorted.length; i++) {
    const current = sorted[i]
    const previous = result[result.length - 1]
    if (current.start <= previous.end) {
      previous.end = Math.max(previous.end, current.end)
    } else {
      result.push({ ...current })
    }
  }

  return result
}

export type MergePlan = {
  /** Shift that keeps existing after the merge, or `null` when the candidate is a new shift. */
  survivorId: string | null
  /** Final range of the survivor (or of the new shift). */
  range: TimeRange
  /** Existing shifts swallowed by the merge (to delete). */
  absorbedIds: string[]
}

/**
 * Plans the merge of `candidate` with the shifts it touches or overlaps, transitively.
 * `sameAssignmentDay` must only contain shifts of the candidate's assignment and day.
 * A shift whose id equals `candidate.id` (the old version when moving/resizing) is ignored.
 *
 * Survivor: the candidate's own id (move/resize), otherwise the earliest absorbed
 * shift (create), otherwise `null` (a brand-new shift).
 */
export function planShiftMerge(
  sameAssignmentDay: Shift[],
  candidate: TimeRange & { id?: string },
): MergePlan {
  const others = sameAssignmentDay.filter((shift) => shift.id !== candidate.id)
  let range: TimeRange = { start: candidate.start, end: candidate.end }
  const absorbed: Shift[] = []
  const pending = [...others]

  let grew = true
  while (grew) {
    grew = false
    for (let i = pending.length - 1; i >= 0; i--) {
      const shift = pending[i]
      if (touchesOrOverlaps(range, shift)) {
        range = { start: Math.min(range.start, shift.start), end: Math.max(range.end, shift.end) }
        absorbed.push(shift)
        pending.splice(i, 1)
        grew = true
      }
    }
  }

  absorbed.sort((a, b) => a.start - b.start)

  if (candidate.id !== undefined) {
    return { survivorId: candidate.id, range, absorbedIds: absorbed.map((shift) => shift.id) }
  }
  if (absorbed.length === 0) return { survivorId: null, range, absorbedIds: [] }
  const [survivor, ...rest] = absorbed
  return { survivorId: survivor.id, range, absorbedIds: rest.map((shift) => shift.id) }
}

export type ClipResult = {
  shifts: Shift[]
  /** Original shifts that were clipped or removed. */
  affected: Shift[]
}

/**
 * Applies `clipToStore` to every shift according to its day's current
 * hours. Used when the store's hours change (or a day is closed) so that
 * no shift is left outside what is allowed.
 */
export function clipShiftsToStore(
  shifts: Shift[],
  store: WeeklyHours,
): ClipResult {
  const result: Shift[] = []
  const affected: Shift[] = []

  for (const shift of shifts) {
    const hours = store[shift.day]
    const clipped = clipToStore(shift, hours)
    if (clipped === null) {
      affected.push(shift)
      continue
    }
    if (clipped.start !== shift.start || clipped.end !== shift.end) {
      affected.push(shift)
    }
    result.push({ ...shift, ...clipped })
  }

  return { shifts: result, affected }
}
