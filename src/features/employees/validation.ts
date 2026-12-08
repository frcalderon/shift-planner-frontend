import type { EmployeeRequest } from '../../api/types'
import { hasAtMostTwoDecimals, parseHoursInput } from '../../domain/hours'

/** Limits of the API (`EmployeeRequest`). */
export const NAME_MAX = 100
export const EMAIL_MAX = 254
export const HOURS_MIN = 0
export const HOURS_MAX = 168

export type EmployeeFormValues = { name: string; email: string; defaultContractedHours: string }
export type EmployeeFormErrors = { name?: string; email?: string; defaultContractedHours?: string }

/** Pragmatic check: one `@`, a non-empty local part, a dotted domain, no spaces. The server has the last word. */
const EMAIL_PATTERN = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/

/**
 * Mirrors the backend rules: `name` required, not blank, 1–100 characters; `email` required, valid, at most 254
 * characters; `defaultContractedHours` a number from 0 to 168 with at most 2 decimals (more are rejected, not
 * rounded). Name and email are trimmed.
 */
export function validateEmployeeForm(values: EmployeeFormValues): {
  errors: EmployeeFormErrors
  request?: EmployeeRequest
} {
  const name = values.name.trim()
  const email = values.email.trim()
  const errors: EmployeeFormErrors = {}

  if (!name) errors.name = 'Name is required.'
  else if (name.length > NAME_MAX) errors.name = `Name must be at most ${NAME_MAX} characters.`

  if (!email) errors.email = 'Email is required.'
  else if (email.length > EMAIL_MAX) errors.email = `Email must be at most ${EMAIL_MAX} characters.`
  else if (!EMAIL_PATTERN.test(email)) errors.email = 'Enter a valid email address.'

  const hours = parseHoursInput(values.defaultContractedHours)
  if (values.defaultContractedHours.trim() === '') errors.defaultContractedHours = 'Contracted hours are required.'
  else if (hours === null) errors.defaultContractedHours = 'Enter a number, for example 37.5.'
  else if (!hasAtMostTwoDecimals(hours)) errors.defaultContractedHours = 'Use at most 2 decimal places.'
  else if (hours < HOURS_MIN || hours > HOURS_MAX) {
    errors.defaultContractedHours = `Hours must be between ${HOURS_MIN} and ${HOURS_MAX}.`
  }

  if (errors.name || errors.email || errors.defaultContractedHours || hours === null) return { errors }
  return { errors, request: { name, email, defaultContractedHours: hours } }
}
