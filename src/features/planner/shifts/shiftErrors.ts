import { api } from '../../../api/client'
import { errorMessage } from '../../../api/errorMessages'
import { hasCode, hasStatus } from '../../../api/errors'
import { shiftFromWire } from '../../../api/mappers'
import { formatTime, parseTime } from '../../../domain/time'
import { DAY_NAME, type DayOfWeek, type Shift } from '../../../domain/types'

/** User-facing copy for a failed shift edit. Logic relies on `status`, `code` and the extra members, never on `message`. */

export const SHIFT_GONE_MESSAGE = 'This shift no longer exists. The latest data has been reloaded.'

export type ShiftErrorContext = {
  /** Name of the employee whose shift was edited (the backend checks overlaps per employee, across stores). */
  employeeName?: string
  /** The store being edited, to say "in this store" when the conflicting shift belongs to it. */
  storeId?: string
  /** Fallback for a 409 SHIFT_OVERLAP without the `conflicting*` members: the shift named by `conflictingShiftId`, if it could be read. */
  conflictingShift?: Shift
}

type OverlapDetails = { day: DayOfWeek; start: number; end: number; store: { hidden: true } | { hidden: false; id: string; name: string } }

/** Reads the `conflicting*` members of a 409 SHIFT_OVERLAP; undefined when any of them is absent or malformed. */
function overlapDetails(extras: Record<string, unknown>): OverlapDetails | undefined {
  const { conflictingDayOfWeek: day, conflictingStartTime, conflictingEndTime, conflictingStoreHidden: hidden } = extras
  const start = typeof conflictingStartTime === 'string' ? parseTime(conflictingStartTime) : null
  const end = typeof conflictingEndTime === 'string' ? parseTime(conflictingEndTime) : null
  if (typeof day !== 'number' || !(day in DAY_NAME) || start === null || end === null || typeof hidden !== 'boolean') return undefined
  if (hidden) return { day: day as DayOfWeek, start, end, store: { hidden: true } }
  const { conflictingStoreId: id, conflictingStoreName: name } = extras
  if (typeof id !== 'string' || typeof name !== 'string') return undefined
  return { day: day as DayOfWeek, start, end, store: { hidden: false, id, name } }
}

/**
 * Message for an error of a shift edit. `STORE_CLOSED`, `SHIFT_OUTSIDE_STORE_HOURS` (with `opensAt`–`closesAt`) and
 * `WEEK_CLOSED` use the shared business copy; `SHIFT_OVERLAP` names the conflicting shift and its store ("in this
 * store", "in another store" when the user cannot see it, or "in <name>"); a 404 means the edited shift is gone.
 * Anything else (412, 5xx, network) gets the generic copy.
 */
export function shiftErrorMessage(error: unknown, { employeeName, storeId, conflictingShift }: ShiftErrorContext = {}): string {
  if (hasCode(error, 'SHIFT_OVERLAP')) {
    const who = employeeName ?? 'This employee'
    const details = overlapDetails(error.extras)
    if (details) {
      const { day, start, end, store } = details
      const where = store.hidden ? 'another store' : store.id === storeId ? 'this store' : store.name
      return `${who} already has a shift on ${DAY_NAME[day]} ${formatTime(start)}–${formatTime(end)} in ${where}.`
    }
    // Older or malformed response: the store is unknown.
    if (!conflictingShift) return `${who} already has an overlapping shift (possibly in another store).`
    const { day, start, end } = conflictingShift
    return `${who} already has a shift on ${DAY_NAME[day]} ${formatTime(start)}–${formatTime(end)} (possibly in another store).`
  }
  if (hasStatus(error, 404)) return SHIFT_GONE_MESSAGE
  return errorMessage(error)
}

/**
 * Like `shiftErrorMessage`, but when a 409 SHIFT_OVERLAP lacks the `conflicting*` members (older backend) it first reads
 * the conflicting shift (`GET /shifts/{id}`). With the members present no request is made.
 */
export async function describeShiftError(error: unknown, context: Omit<ShiftErrorContext, 'conflictingShift'> = {}): Promise<string> {
  const conflictingId = hasCode(error, 'SHIFT_OVERLAP') && !overlapDetails(error.extras) ? error.extras.conflictingShiftId : undefined
  let conflictingShift: Shift | undefined
  if (typeof conflictingId === 'string') {
    try {
      conflictingShift = shiftFromWire(await api.get('/shifts/{id}', { params: { path: { id: conflictingId } } }))
    } catch {
      // Without the details the message stays generic; the edit has failed either way.
    }
  }
  return shiftErrorMessage(error, { ...context, conflictingShift })
}
