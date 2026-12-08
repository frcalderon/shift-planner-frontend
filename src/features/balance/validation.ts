import type { CreateBalanceAdjustmentRequest } from '../../api/types'
import { hasAtMostTwoDecimals, parseHoursInput } from '../../domain/hours'

/** Limits of the API (`CreateBalanceAdjustmentRequest`). */
export const ADJUSTMENT_HOURS_MAX = 9999.99
export const REASON_MAX = 500

export type AdjustmentFormValues = { hours: string; reason: string }
export type AdjustmentFormErrors = { hours?: string; reason?: string }

/** Signed hours as typed: optional `+`, `-` or `−` (U+2212) followed by what `parseHoursInput` accepts. */
export function parseSignedHoursInput(text: string): number | null {
  const value = text.trim()
  const sign = value.startsWith('-') || value.startsWith('−') ? -1 : 1
  const unsigned = /^[+\-−]/.test(value) ? value.slice(1) : value
  const parsed = parseHoursInput(unsigned)
  if (parsed === null) return null
  return parsed === 0 ? 0 : sign * parsed
}

/**
 * Mirrors the backend rules: `hours` signed, not zero, at most 2 decimals, |hours| ≤ 9999.99; `reason` required,
 * not blank, at most 500 characters (trimmed before sending).
 */
export function validateAdjustmentForm(values: AdjustmentFormValues): {
  errors: AdjustmentFormErrors
  request?: CreateBalanceAdjustmentRequest
} {
  const errors: AdjustmentFormErrors = {}
  const hours = parseSignedHoursInput(values.hours)
  const reason = values.reason.trim()

  if (values.hours.trim() === '') errors.hours = 'Hours are required.'
  else if (hours === null) errors.hours = 'Enter a number, for example 2.5 or -1.25.'
  else if (!hasAtMostTwoDecimals(hours)) errors.hours = 'Use at most 2 decimal places.'
  else if (hours === 0) errors.hours = 'Hours cannot be zero.'
  else if (Math.abs(hours) > ADJUSTMENT_HOURS_MAX) errors.hours = `Hours must be between -${ADJUSTMENT_HOURS_MAX} and ${ADJUSTMENT_HOURS_MAX}.`

  if (!reason) errors.reason = 'Reason is required.'
  else if (reason.length > REASON_MAX) errors.reason = `Reason must be at most ${REASON_MAX} characters.`

  if (errors.hours || errors.reason || hours === null) return { errors }
  return { errors, request: { hours, reason } }
}
