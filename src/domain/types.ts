/** Minutes since midnight, or a duration in minutes (integers). */
export type Minutes = number

/** Decimal hours with 2 places (server/contract hours, e.g. contracted hours). */
export type Hours = number

/** ISO day of week: 1 = Monday … 7 = Sunday. */
export type DayOfWeek = 1 | 2 | 3 | 4 | 5 | 6 | 7

export const DAYS_OF_WEEK: readonly DayOfWeek[] = [1, 2, 3, 4, 5, 6, 7]

export const DAY_NAME: Record<DayOfWeek, string> = {
  1: 'Monday',
  2: 'Tuesday',
  3: 'Wednesday',
  4: 'Thursday',
  5: 'Friday',
  6: 'Saturday',
  7: 'Sunday',
}

export function isDayOfWeek(n: unknown): n is DayOfWeek {
  return typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= 7
}

export type DayHours =
  | { closed: true }
  | { closed: false; opens: Minutes; closes: Minutes } // opens < closes

export type WeeklyHours = Record<DayOfWeek, DayHours>

export type Worker = {
  id: string
  name: string
  color: string // will be used in the coverage view (post-MVP)
  contractHours?: number // 40, 30, 20… to compare against assigned hours
}

export type TimeRange = { start: Minutes; end: Minutes } // half-open [start, end)

export type Shift = TimeRange & {
  id: string
  assignmentId: string // in the local prototype a Worker.id stands in for the assignment id
  day: DayOfWeek
  version: number // from the API; 0 for local prototype shifts
}

export type AppState = {
  version: 2 // for future localStorage migrations (local prototype only)
  granularityMin: 15
  store: WeeklyHours
  workers: Worker[]
  shifts: Shift[] // flat list; several shifts per day and worker
}
