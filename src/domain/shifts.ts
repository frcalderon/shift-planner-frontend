import { GRID_MINUTES, MAX_TIME } from './time'
import type { DayHours, Minutes, Shift, TimeRange } from './types'

/** True for an integer number of minutes that is a multiple of the 15-minute grid. */
export function isOnGrid(minutes: Minutes): boolean {
  return Number.isInteger(minutes) && minutes % GRID_MINUTES === 0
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

/** Half-open overlap: [540, 600) and [600, 660) do not overlap. */
export function overlaps(a: TimeRange, b: TimeRange): boolean {
  return a.start < b.end && b.start < a.end
}

/** Merge criterion: overlapping or touching ranges (one's end equals the other's start). */
export function touchesOrOverlaps(a: TimeRange, b: TimeRange): boolean {
  return a.start <= b.end && b.start <= a.end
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
