// Pure conversions between the wire format (src/api/types.ts, generated from the OpenAPI
// spec) and the domain model (src/domain). This is the only place where "HH:mm" strings,
// nullable times and the wire shapes meet the domain. No fetch here.
//
// Mappers do not enforce business invariants (15-minute grid, <= 23:45): the server is
// authoritative on reads and the client validates (`validateShift`) before writing.
// On malformed data they throw `ContractError`.
import { roundHours } from '../domain/hours'
import { isValidIsoWeek, type CalendarDate, type IsoWeek } from '../domain/isoWeek'
import type { WeekPlan } from '../domain/weekPlan'
import { MINUTES_PER_DAY, formatTime, parseTime } from '../domain/time'
import { DAYS_OF_WEEK, isDayOfWeek } from '../domain/types'
import type { DayHours, DayOfWeek, Hours, Minutes, Shift, WeeklyHours } from '../domain/types'
import type {
  DayHours as ApiDayHours,
  Shift as ApiShift,
  ShiftCreateRequest as ApiShiftCreateRequest,
  ShiftUpdateRequest as ApiShiftUpdateRequest,
  WeekOverview as ApiWeekOverview,
} from './types'

/** The server sent (or the client was about to send) data that breaks the API contract. */
export class ContractError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ContractError'
  }
}

// --- Primitives ---------------------------------------------------------------------

/** "09:30" -> 570. Throws on anything but a strict "HH:mm". */
export function timeFromWire(time: string): Minutes {
  const minutes = typeof time === 'string' ? parseTime(time) : null
  if (minutes === null) throw new ContractError(`Invalid time "${String(time)}": expected HH:mm`)
  return minutes
}

/** 570 -> "09:30". Throws unless an integer in 0..1439. */
export function timeToWire(minutes: Minutes): string {
  if (!Number.isInteger(minutes) || minutes < 0 || minutes >= MINUTES_PER_DAY) {
    throw new ContractError(`Invalid minutes ${minutes}: expected an integer in 0..${MINUTES_PER_DAY - 1}`)
  }
  return formatTime(minutes)
}

export function dayOfWeekFromWire(n: number): DayOfWeek {
  if (!isDayOfWeek(n)) throw new ContractError(`Invalid dayOfWeek ${String(n)}: expected 1..7`)
  return n
}

export function isoWeekFromWire(week: { year: number; week: number }): IsoWeek {
  if (!isValidIsoWeek(week.year, week.week)) {
    throw new ContractError(`Invalid ISO week ${String(week.year)}-W${String(week.week)}`)
  }
  return { year: week.year, week: week.week }
}

export function hoursFromWire(n: number): Hours {
  if (typeof n !== 'number' || !Number.isFinite(n)) throw new ContractError(`Invalid hours ${String(n)}`)
  return roundHours(n)
}

export function hoursToWire(hours: Hours): number {
  if (!Number.isFinite(hours)) throw new ContractError(`Invalid hours ${String(hours)}`)
  return roundHours(hours)
}

// --- Store hours --------------------------------------------------------------------

/**
 * An open day needs both times; a closed day ignores any times it carries.
 * Returns the day of week together with its hours.
 */
export function dayHoursFromWire(day: ApiDayHours): [DayOfWeek, DayHours] {
  const dayOfWeek = dayOfWeekFromWire(day.dayOfWeek)
  if (day.closed) return [dayOfWeek, { closed: true }]
  if (day.opensAt == null || day.closesAt == null) {
    throw new ContractError(`Open day ${dayOfWeek} needs opensAt and closesAt`)
  }
  return [dayOfWeek, { closed: false, opens: timeFromWire(day.opensAt), closes: timeFromWire(day.closesAt) }]
}

export function dayHoursToWire(day: DayOfWeek, hours: DayHours): ApiDayHours {
  if (hours.closed) return { dayOfWeek: day, closed: true, opensAt: null, closesAt: null }
  return { dayOfWeek: day, closed: false, opensAt: timeToWire(hours.opens), closesAt: timeToWire(hours.closes) }
}

/** Exactly 7 distinct days (any order), otherwise `ContractError`. */
export function weeklyHoursFromWire(schedule: { days: ApiDayHours[] }): WeeklyHours {
  if (schedule.days.length !== DAYS_OF_WEEK.length) {
    throw new ContractError(`Expected 7 days, got ${schedule.days.length}`)
  }
  const result: Partial<Record<DayOfWeek, DayHours>> = {}
  for (const apiDay of schedule.days) {
    const [day, hours] = dayHoursFromWire(apiDay)
    if (result[day]) throw new ContractError(`Duplicate day ${day}`)
    result[day] = hours
  }
  return result as WeeklyHours
}

/** Days listed Monday to Sunday. */
export function weeklyHoursToWire(weekly: WeeklyHours): { days: ApiDayHours[] } {
  return { days: DAYS_OF_WEEK.map((day) => dayHoursToWire(day, weekly[day])) }
}

// --- Shifts -------------------------------------------------------------------------

export function shiftFromWire(shift: ApiShift): Shift {
  return {
    id: shift.id,
    assignmentId: shift.assignmentId,
    day: dayOfWeekFromWire(shift.dayOfWeek),
    start: timeFromWire(shift.startTime),
    end: timeFromWire(shift.endTime),
    version: shift.version,
  }
}

export function shiftToCreateRequest(shift: {
  assignmentId: string
  day: DayOfWeek
  start: Minutes
  end: Minutes
}): ApiShiftCreateRequest {
  return {
    assignmentId: shift.assignmentId,
    dayOfWeek: shift.day,
    startTime: timeToWire(shift.start),
    endTime: timeToWire(shift.end),
  }
}

export function shiftToUpdateRequest(shift: { day: DayOfWeek; start: Minutes; end: Minutes }): ApiShiftUpdateRequest {
  return {
    dayOfWeek: shift.day,
    startTime: timeToWire(shift.start),
    endTime: timeToWire(shift.end),
  }
}

// --- Week overview ------------------------------------------------------------------

/** "2026-12-07" -> { year: 2026, month: 12, day: 7 }. Throws unless a real calendar date. */
export function calendarDateFromWire(date: string): CalendarDate {
  const match = typeof date === 'string' ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(date) : null
  if (!match) throw new ContractError(`Invalid date "${String(date)}": expected yyyy-MM-dd`)
  const result = { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) }
  const probe = new Date(0)
  probe.setUTCFullYear(result.year, result.month - 1, result.day)
  if (probe.getUTCFullYear() !== result.year || probe.getUTCMonth() + 1 !== result.month || probe.getUTCDate() !== result.day) {
    throw new ContractError(`Invalid date "${date}"`)
  }
  return result
}

/** The week overview as domain data; shifts of all assignments are flattened into `shifts`. */
export function weekPlanFromWire(overview: ApiWeekOverview): WeekPlan {
  const days = {} as Record<DayOfWeek, Hours>
  for (const total of overview.totals.days) days[dayOfWeekFromWire(total.dayOfWeek)] = hoursFromWire(total.plannedHours)
  for (const day of DAYS_OF_WEEK) days[day] ??= 0

  return {
    storeId: overview.storeId,
    week: isoWeekFromWire(overview),
    startDate: calendarDateFromWire(overview.startDate),
    endDate: calendarDateFromWire(overview.endDate),
    schedule: weeklyHoursFromWire(overview.schedule),
    scheduleSource: overview.schedule.source,
    assignments: overview.assignments.map((assignment) => ({
      id: assignment.id,
      employeeId: assignment.employeeId,
      employeeName: assignment.employeeName,
      contractedHours: hoursFromWire(assignment.contractedHours),
      version: assignment.version,
      changedSincePublication: assignment.changedSincePublication,
      server: {
        planned: hoursFromWire(assignment.plannedHours),
        contracted: hoursFromWire(assignment.contractedHours),
        difference: hoursFromWire(assignment.difference),
        daysWorked: assignment.daysWorked,
        daysOff: assignment.daysOff,
      },
    })),
    shifts: overview.assignments.flatMap((assignment) => assignment.shifts.map(shiftFromWire)),
    serverTotals: {
      days,
      planned: hoursFromWire(overview.totals.plannedHours),
      contracted: hoursFromWire(overview.totals.contractedHours),
      difference: hoursFromWire(overview.totals.difference),
    },
    closed: overview.closed,
    closedAt: overview.closedAt,
    closedBy: overview.closedBy,
    published: overview.published,
    publishedAt: overview.publishedAt ?? null,
    publishedBy: overview.publishedBy ?? null,
    changedSincePublication: overview.changedSincePublication,
    removedEmployees: overview.removedEmployees.map(({ employeeId, employeeName }) => ({ employeeId, employeeName })),
  }
}
