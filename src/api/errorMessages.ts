import { AuthUnavailableError } from '../auth'
import { isApiError, NetworkError } from './errors'
import type { ApiError } from './errors'
import type { FieldError } from './types'

/** User-facing copy (English) for API errors. Logic never depends on these strings, only on codes. */

const FIELD_MESSAGES: Record<string, string> = {
  NotNull: 'This field is required.',
  NotBlank: 'This field is required.',
  Blank: 'This field cannot be blank.',
  Size: 'The length is not within the allowed range.',
  Min: 'The value is too low.',
  Max: 'The value is too high.',
  InvalidCharacter: 'Contains characters that are not allowed.',
  InvalidFormat: 'The format is not valid.',
  Scale: 'Too many decimal places (at most 2).',
  InvalidTimeRange: 'The closing time must be after the opening time.',
  InvalidTimeFormat: 'Use the time format HH:mm.',
  InvalidTimeGranularity: 'Times must be on a 15-minute grid.',
  InvalidIsoWeek: 'That is not a valid ISO week.',
  Email: 'Enter a valid email address.',
}

const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

type Extras = Record<string, unknown>

const day = (extras: Extras) => {
  const index = typeof extras.dayOfWeek === 'number' ? extras.dayOfWeek - 1 : -1
  return DAY_NAMES[index] ?? 'that day'
}

const BUSINESS_MESSAGES: Record<string, (extras: Extras) => string> = {
  STORE_HAS_ASSIGNMENTS: () => 'This store has weekly assignments and cannot be deleted.',
  STORE_HAS_BALANCE_MOVEMENTS: () => 'This store has balance movements and cannot be deleted.',
  EMPLOYEE_EMAIL_TAKEN: ({ email }) =>
    typeof email === 'string' ? `Another employee already uses the email ${email}.` : 'Another employee already uses that email.',
  EMPLOYEE_HAS_ASSIGNMENTS: () => 'This employee has weekly assignments and cannot be deleted.',
  EMPLOYEE_HAS_BALANCE_MOVEMENTS: () => 'This employee has balance movements and cannot be deleted.',
  EMPLOYEE_ALREADY_ASSIGNED: () => 'This employee is already assigned to the store for that week.',
  STORE_CLOSED: (extras) => `The store is closed on ${day(extras)}.`,
  SHIFT_OUTSIDE_STORE_HOURS: (extras) => {
    const { opensAt, closesAt } = extras
    const hours = typeof opensAt === 'string' && typeof closesAt === 'string' ? ` (${opensAt}–${closesAt})` : ''
    return `The shift is outside the store opening hours on ${day(extras)}${hours}.`
  },
  SHIFT_OVERLAP: () => 'The shift overlaps another shift of the same employee.',
  WEEK_CLOSED: () => 'This week is closed and can no longer be changed.',
  WEEK_ALREADY_CLOSED: () => 'This week has already been closed.',
  WEEK_NOT_ENDED: () => 'The week has not ended yet and cannot be closed.',
  WEEK_ALREADY_ENDED: () => 'This week has already ended and can no longer be published.',
  WEEK_WITHOUT_ASSIGNMENTS: () => 'There are no assignments in this week, so there is nothing to publish.',
  SCHEDULE_CONFLICTS_WITH_SHIFTS: () => 'The new opening hours conflict with shifts already planned that week.',
}

/** Message for one field error, by `code`; falls back to the server text, then to a generic one. */
export function fieldErrorMessage(error: Pick<FieldError, 'code'> & { message?: string }): string {
  return FIELD_MESSAGES[error.code] ?? (error.message?.trim() || 'The value is not valid.')
}

/** Message for a business `code` (using the problem's extra members), or `undefined` if unknown. */
export function businessErrorMessage(code: string, extras: Extras = {}): string | undefined {
  return BUSINESS_MESSAGES[code]?.(extras)
}

export const STALE_VERSION_MESSAGE = 'Someone else changed this while you were editing. The latest data has been reloaded.'
export const CONNECTION_MESSAGE = 'Cannot reach the server. Check your connection and try again.'
export const GENERIC_MESSAGE = 'Something went wrong. Please try again.'
export const FORBIDDEN_MESSAGE = "You don't have permission to do this."
export const BUG_MESSAGE = 'This is a bug in the application (a version was missing from the request). Please report it.'

/** A single user-facing message for any error thrown by the API layer or the auth layer. */
export function errorMessage(error: unknown): string {
  if (error instanceof NetworkError || error instanceof AuthUnavailableError) return CONNECTION_MESSAGE
  if (!isApiError(error)) return GENERIC_MESSAGE
  return apiErrorMessage(error)
}

function apiErrorMessage(error: ApiError): string {
  // Business rules are answered as 409 (checked before the version, so they never show up as 412).
  if (error.code) {
    const message = businessErrorMessage(error.code, error.extras)
    if (message) return message
  }
  switch (error.status) {
    case 400:
      return 'Some values are not valid. Please check the form.'
    case 401:
      return 'Your session has expired. Please sign in again.'
    case 403:
      return FORBIDDEN_MESSAGE
    case 404:
      return 'That item no longer exists.'
    case 412:
      return STALE_VERSION_MESSAGE
    case 428:
      return BUG_MESSAGE
    default:
      return GENERIC_MESSAGE
  }
}
