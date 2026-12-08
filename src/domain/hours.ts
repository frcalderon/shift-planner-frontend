// Hours are decimals with 2 places on the API contract (e.g. contracted hours
// 37.33). Durations inside the app stay in integer minutes; convert with these
// helpers only for contracted/server hours and for display.
import type { Hours, Minutes } from './types'

/** Rounds to 2 decimals, symmetric for negatives; never returns -0. */
export function roundHours(hours: Hours): Hours {
  const rounded = (Math.sign(hours) * Math.round((Math.abs(hours) + Number.EPSILON) * 100)) / 100
  return rounded === 0 ? 0 : rounded
}

/** Exact on the 15-minute grid (multiples of 0.25). */
export function minutesToHours(minutes: Minutes): Hours {
  return minutes / 60
}

export function hoursToMinutes(hours: Hours): Minutes {
  return Math.round(hours * 60)
}

/** True when the value has no more than 2 decimals (the backend rejects more rather than rounding). */
export function hasAtMostTwoDecimals(hours: Hours): boolean {
  const scaled = hours * 100
  return Number.isFinite(scaled) && Math.abs(scaled - Math.round(scaled)) < 1e-9
}

/** 38.5 -> "38.50 h" */
export function formatHours(hours: Hours): string {
  return `${roundHours(hours).toFixed(2)} h`
}

/** 1.5 -> "+1.50 h", -1.5 -> "−1.50 h" (U+2212), 0 -> "0.00 h" */
export function formatSignedHours(hours: Hours): string {
  const rounded = roundHours(hours)
  if (rounded > 0) return `+${rounded.toFixed(2)} h`
  if (rounded < 0) return `−${Math.abs(rounded).toFixed(2)} h`
  return '0.00 h'
}

/** 270 -> "4.50 h" (formats a duration in minutes). */
export function formatDuration(minutes: Minutes): string {
  return formatHours(minutesToHours(minutes))
}

/**
 * Parses what a user typed in an hours field: digits with an optional decimal part, `.` or `,` as separator
 * ("37", "37.5", "37,25"). Returns `null` for anything else (empty, signs, exponents, text). It does NOT limit
 * the decimals: check them with `hasAtMostTwoDecimals`.
 */
export function parseHoursInput(text: string): Hours | null {
  const value = text.trim()
  if (!/^(\d+([.,]\d*)?|[.,]\d+)$/.test(value)) return null
  const parsed = Number(value.replace(',', '.'))
  return Number.isFinite(parsed) ? parsed : null
}

/** Value for an hours input: 37.5 -> "37.50". */
export function formatHoursInput(hours: Hours): string {
  return roundHours(hours).toFixed(2)
}
