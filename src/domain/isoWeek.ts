// ISO-8601 week utilities. No date library: all arithmetic runs on UTC
// timestamps built from calendar dates, so it never depends on the time zone
// or on DST. Only `currentIsoWeek` reads the local clock (and it is injectable).
import type { DayOfWeek } from './types'

/** ISO week-based year (1..9999) and week number (1..53). */
export type IsoWeek = { year: number; week: number }
/** Plain calendar date, month 1..12. */
export type CalendarDate = { year: number; month: number; day: number }

const MS_PER_DAY = 86_400_000
const MIN_YEAR = 1
const MAX_YEAR = 9999

// `Date.UTC(y, ...)` maps years 0..99 to 1900..1999, so build dates with setUTCFullYear.
function utcMs(year: number, month: number, day: number): number {
  const d = new Date(0)
  d.setUTCFullYear(year, month - 1, day)
  return d.getTime()
}

function addDays(date: CalendarDate, days: number): CalendarDate {
  const d = new Date(utcMs(date.year, date.month, date.day) + days * MS_PER_DAY)
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() }
}

function weekdayIndex(date: CalendarDate): number {
  // 0 = Monday … 6 = Sunday
  return (new Date(utcMs(date.year, date.month, date.day)).getUTCDay() + 6) % 7
}

/** ISO day of week of a calendar date (1 = Monday … 7 = Sunday). */
export function isoDayOfWeek(date: CalendarDate): DayOfWeek {
  return (weekdayIndex(date) + 1) as DayOfWeek
}

/** ISO week (week-based year and number) that contains `date`. */
export function isoWeekOf(date: CalendarDate): IsoWeek {
  const thursday = addDays(date, 3 - weekdayIndex(date))
  const dayOfYear = Math.round(
    (utcMs(thursday.year, thursday.month, thursday.day) - utcMs(thursday.year, 1, 1)) / MS_PER_DAY,
  )
  return { year: thursday.year, week: 1 + Math.floor(dayOfYear / 7) }
}

/** Number of ISO weeks in a year (52 or 53). 28 December is always in the last week. */
export function weeksInYear(year: number): number {
  return isoWeekOf({ year, month: 12, day: 28 }).week
}

/** Monday of an ISO week. */
export function mondayOf(week: IsoWeek): CalendarDate {
  const jan4: CalendarDate = { year: week.year, month: 1, day: 4 }
  const week1Monday = addDays(jan4, -weekdayIndex(jan4))
  return addDays(week1Monday, (week.week - 1) * 7)
}

/** Sunday of an ISO week. */
export function sundayOf(week: IsoWeek): CalendarDate {
  return addDays(mondayOf(week), 6)
}

/** Calendar date of a given day of an ISO week. */
export function dateOf(week: IsoWeek, dayOfWeek: DayOfWeek): CalendarDate {
  return addDays(mondayOf(week), dayOfWeek - 1)
}

/** True when year is within 1..9999 and week exists in that year (53 only in long years). */
export function isValidIsoWeek(year: number, week: number): boolean {
  if (!Number.isInteger(year) || !Number.isInteger(week)) return false
  if (year < MIN_YEAR || year > MAX_YEAR) return false
  return week >= 1 && week <= weeksInYear(year)
}

/** Strict parser for route params ("2026", "50"). Returns null when invalid. */
export function parseIsoWeek(yearStr: string, weekStr: string): IsoWeek | null {
  if (!/^\d{1,4}$/.test(yearStr) || !/^\d{1,2}$/.test(weekStr)) return null
  const year = Number(yearStr)
  const week = Number(weekStr)
  return isValidIsoWeek(year, week) ? { year, week } : null
}

/** Following ISO week, or null if it would leave the 1..9999 range. */
export function nextIsoWeek(w: IsoWeek): IsoWeek | null {
  if (w.week < weeksInYear(w.year)) return { year: w.year, week: w.week + 1 }
  if (w.year >= MAX_YEAR) return null
  return { year: w.year + 1, week: 1 }
}

/** Previous ISO week, or null if it would leave the 1..9999 range. */
export function prevIsoWeek(w: IsoWeek): IsoWeek | null {
  if (w.week > 1) return { year: w.year, week: w.week - 1 }
  if (w.year <= MIN_YEAR) return null
  return { year: w.year - 1, week: weeksInYear(w.year - 1) }
}

/** ISO week of the local calendar date of `now`. */
export function currentIsoWeek(now: Date = new Date()): IsoWeek {
  return isoWeekOf({ year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() })
}

export function compareIsoWeeks(a: IsoWeek, b: IsoWeek): number {
  return a.year !== b.year ? a.year - b.year : a.week - b.week
}

export function isoWeeksEqual(a: IsoWeek, b: IsoWeek): boolean {
  return a.year === b.year && a.week === b.week
}

/** { 2026, 50 } -> "2026-W50" */
export function formatIsoWeek(w: IsoWeek): string {
  return `${String(w.year).padStart(4, '0')}-W${String(w.week).padStart(2, '0')}`
}

const MONTH_ABBR = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/**
 * Header label of a week: "2026-W50 · 7–13 Dec 2026". Weeks that cross a month show both months
 * ("26 Oct–1 Nov 2026") and weeks that cross a year show both years ("28 Dec 2026–3 Jan 2027").
 */
export function formatWeekLabel(w: IsoWeek): string {
  const start = mondayOf(w)
  const end = sundayOf(w)
  const month = (date: CalendarDate) => MONTH_ABBR[date.month - 1]
  let range: string
  if (start.year !== end.year) {
    range = `${start.day} ${month(start)} ${start.year}–${end.day} ${month(end)} ${end.year}`
  } else if (start.month !== end.month) {
    range = `${start.day} ${month(start)}–${end.day} ${month(end)} ${end.year}`
  } else {
    range = `${start.day}–${end.day} ${month(end)} ${end.year}`
  }
  return `${formatIsoWeek(w)} · ${range}`
}

/** { 2026, 12, 7 } -> "2026-12-07" */
export function toIsoDate(d: CalendarDate): string {
  return `${String(d.year).padStart(4, '0')}-${String(d.month).padStart(2, '0')}-${String(d.day).padStart(2, '0')}`
}
