import { api } from '../../../api/client'
import { errorMessage } from '../../../api/errorMessages'
import { hasCode, hasStatus } from '../../../api/errors'
import { shiftFromWire } from '../../../api/mappers'
import { formatTime } from '../../../domain/time'
import { DAY_NAME, type Shift } from '../../../domain/types'

/** User-facing copy for a failed shift edit. Logic relies on `status`, `code` and the extra members, never on `message`. */

export const SHIFT_GONE_MESSAGE = 'This shift no longer exists. The latest data has been reloaded.'

export type ShiftErrorContext = {
  /** Name of the employee whose shift was edited (the backend checks overlaps per employee, across stores). */
  employeeName?: string
  /** The shift named by `conflictingShiftId` of a 409 SHIFT_OVERLAP, if it could be read. */
  conflictingShift?: Shift
}

/**
 * Message for an error of a shift edit. `STORE_CLOSED`, `SHIFT_OUTSIDE_STORE_HOURS` (with `opensAt`–`closesAt`) and
 * `WEEK_CLOSED` use the shared business copy; `SHIFT_OVERLAP` names the conflicting shift, which may belong to another
 * store; a 404 means the edited shift is gone. Anything else (412, 5xx, network) gets the generic copy.
 */
export function shiftErrorMessage(error: unknown, { employeeName, conflictingShift }: ShiftErrorContext = {}): string {
  if (hasCode(error, 'SHIFT_OVERLAP')) {
    // The 409 does not say which store the other shift belongs to yet (a backend change is requested): once it
    // does, name the store here instead of "possibly in another store".
    const who = employeeName ?? 'This employee'
    if (!conflictingShift) return `${who} already has an overlapping shift (possibly in another store).`
    const { day, start, end } = conflictingShift
    return `${who} already has a shift on ${DAY_NAME[day]} ${formatTime(start)}–${formatTime(end)} (possibly in another store).`
  }
  if (hasStatus(error, 404)) return SHIFT_GONE_MESSAGE
  return errorMessage(error)
}

/** Like `shiftErrorMessage`, but first reads the conflicting shift of a 409 SHIFT_OVERLAP (`GET /shifts/{id}`). */
export async function describeShiftError(error: unknown, context: Omit<ShiftErrorContext, 'conflictingShift'> = {}): Promise<string> {
  const conflictingId = hasCode(error, 'SHIFT_OVERLAP') ? error.extras.conflictingShiftId : undefined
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
