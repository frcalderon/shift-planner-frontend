import { GRID_MINUTES, MAX_TIME } from '../../domain/time'
import { DAYS_OF_WEEK } from '../../domain/types'
import type { DayOfWeek, Minutes, WeeklyHours } from '../../domain/types'

/**
 * A day while it is being edited: an open day may still lack a time (an empty `<input type="time">`).
 * A domain `DayHours` is always a valid draft.
 */
export type DayDraft = { closed: true } | { closed: false; opens: Minutes | null; closes: Minutes | null }
export type WeeklyHoursDraft = Record<DayOfWeek, DayDraft>

export type DayErrors = { opensAt?: string; closesAt?: string }
export type WeeklyHoursErrors = Partial<Record<DayOfWeek, DayErrors>>

/** Times given to a day when it is switched from closed to open. */
export const DEFAULT_OPENS: Minutes = 9 * 60
export const DEFAULT_CLOSES: Minutes = 17 * 60

export const allClosed = (): WeeklyHoursDraft => ({
  1: { closed: true },
  2: { closed: true },
  3: { closed: true },
  4: { closed: true },
  5: { closed: true },
  6: { closed: true },
  7: { closed: true },
})

export function isAllClosed(hours: WeeklyHoursDraft): boolean {
  return DAYS_OF_WEEK.every((day) => hours[day].closed)
}

/** Closing a day drops its times; opening it starts from 09:00–17:00. */
export function setDayClosed(day: DayDraft, closed: boolean): DayDraft {
  if (closed) return { closed: true }
  return day.closed ? { closed: false, opens: DEFAULT_OPENS, closes: DEFAULT_CLOSES } : day
}

const isOnGrid = (minutes: Minutes) => Number.isInteger(minutes) && minutes % GRID_MINUTES === 0

/**
 * Mirrors the backend rules for one day: times required when open, on the 15-minute grid, `opens < closes`,
 * `closes <= 23:45`. A closed day has no times, so nothing to check.
 */
export function validateDayDraft(day: DayDraft): DayErrors {
  if (day.closed) return {}
  const errors: DayErrors = {}
  if (day.opens === null) errors.opensAt = 'Enter an opening time.'
  else if (day.opens < 0 || !isOnGrid(day.opens)) errors.opensAt = 'Use 15-minute steps.'
  if (day.closes === null) errors.closesAt = 'Enter a closing time.'
  else if (!isOnGrid(day.closes)) errors.closesAt = 'Use 15-minute steps.'
  else if (day.closes > MAX_TIME) errors.closesAt = 'The latest closing time is 23:45.'
  if (!errors.opensAt && !errors.closesAt && day.opens !== null && day.closes !== null && day.opens >= day.closes) {
    errors.closesAt = 'The closing time must be after the opening time.'
  }
  return errors
}

/** Errors per day; days without errors are omitted. */
export function validateWeeklyHours(hours: WeeklyHoursDraft): WeeklyHoursErrors {
  const errors: WeeklyHoursErrors = {}
  for (const day of DAYS_OF_WEEK) {
    const dayErrors = validateDayDraft(hours[day])
    if (dayErrors.opensAt || dayErrors.closesAt) errors[day] = dayErrors
  }
  return errors
}

export const hasErrors = (errors: WeeklyHoursErrors) => Object.keys(errors).length > 0

/** The domain hours when the draft is valid, otherwise `null`. */
export function toWeeklyHours(hours: WeeklyHoursDraft): WeeklyHours | null {
  if (hasErrors(validateWeeklyHours(hours))) return null
  const result = {} as WeeklyHours
  for (const day of DAYS_OF_WEEK) {
    const value = hours[day]
    result[day] = value.closed ? { closed: true } : { closed: false, opens: value.opens as Minutes, closes: value.closes as Minutes }
  }
  return result
}

export function weeklyHoursEqual(a: WeeklyHoursDraft, b: WeeklyHoursDraft): boolean {
  return DAYS_OF_WEEK.every((day) => {
    const x = a[day]
    const y = b[day]
    if (x.closed || y.closed) return x.closed === y.closed
    return x.opens === y.opens && x.closes === y.closes
  })
}

/** Backend field path of a day's input: index 0 = Monday (`days[0].opensAt`). */
export const fieldPath = (day: DayOfWeek, field: 'opensAt' | 'closesAt') => `days[${day - 1}].${field}`
export const dayPath = (day: DayOfWeek) => `days[${day - 1}]`

/** Paths the editor can show on a row: `days[0]` to `days[6]`, with or without `.opensAt` / `.closesAt`. */
const ROW_PATH = /^days\[[0-6]\](\.(opensAt|closesAt))?$/

/** Messages of server errors the editor cannot place on a row (unknown path or day index), to show with the form. */
export function unplacedServerErrors(errors: Record<string, string>): string[] {
  return Object.entries(errors)
    .filter(([path]) => !ROW_PATH.test(path))
    .map(([, message]) => message)
}
