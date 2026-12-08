import { minutesToHours, roundHours } from './hours'
import { DAYS_OF_WEEK } from './types'
import type { DayOfWeek, Hours, Shift } from './types'

function shiftsForAssignment(assignmentId: string, shifts: Shift[]): Shift[] {
  return shifts.filter((shift) => shift.assignmentId === assignmentId)
}

function sumMinutes(shifts: Shift[]): number {
  return shifts.reduce((total, shift) => total + (shift.end - shift.start), 0)
}

/** Total hours worked in the week by a worker (e.g. 38.5). */
export function weekHours(assignmentId: string, shifts: Shift[]): number {
  return minutesToHours(sumMinutes(shiftsForAssignment(assignmentId, shifts)))
}

/** Number of distinct days on which the worker has at least one shift. */
export function workedDays(assignmentId: string, shifts: Shift[]): number {
  const days = new Set(shiftsForAssignment(assignmentId, shifts).map((shift) => shift.day))
  return days.size
}

/** Days of the week (out of 7) on which the worker has no shift at all. */
export function daysOff(assignmentId: string, shifts: Shift[]): number {
  return DAYS_OF_WEEK.length - workedDays(assignmentId, shifts)
}

/** Hours worked by a worker on a specific day. */
export function hoursPerDay(assignmentId: string, day: DayOfWeek, shifts: Shift[]): number {
  return minutesToHours(sumMinutes(shiftsForAssignment(assignmentId, shifts).filter((shift) => shift.day === day)))
}

/** Total store hours for the week, summing all workers. */
export function storeTotalHours(shifts: Shift[]): number {
  return minutesToHours(sumMinutes(shifts))
}

/** Total store hours on a given day, summing all workers. */
export function storeHoursPerDay(day: DayOfWeek, shifts: Shift[]): number {
  return minutesToHours(sumMinutes(shifts.filter((shift) => shift.day === day)))
}

/** Stats of one assignment, in the shape of the server's week overview (hours rounded to 2 decimals). */
export type AssignmentStats = {
  planned: Hours
  contracted: Hours
  difference: Hours
  daysWorked: number
  daysOff: number
}

export type WeekStats = {
  byAssignment: Record<string, AssignmentStats>
  byDay: Record<DayOfWeek, Hours>
  week: { planned: Hours; contracted: Hours; difference: Hours }
}

/**
 * Local equivalent of the week overview's stats, computed from the assignments and the shifts (cached or optimistic).
 * Server semantics: `daysOff = 7 - daysWorked` whether or not the store is open on those days.
 */
export function computeWeekStats(input: {
  assignments: readonly { id: string; contractedHours: Hours }[]
  shifts: Shift[]
}): WeekStats {
  const { assignments, shifts } = input
  const byAssignment: Record<string, AssignmentStats> = {}
  let contracted = 0
  for (const assignment of assignments) {
    const planned = weekHours(assignment.id, shifts)
    const daysWorked = workedDays(assignment.id, shifts)
    contracted += assignment.contractedHours
    byAssignment[assignment.id] = {
      planned: roundHours(planned),
      contracted: roundHours(assignment.contractedHours),
      difference: roundHours(planned - assignment.contractedHours),
      daysWorked,
      daysOff: DAYS_OF_WEEK.length - daysWorked,
    }
  }

  const byDay = {} as Record<DayOfWeek, Hours>
  for (const day of DAYS_OF_WEEK) byDay[day] = roundHours(storeHoursPerDay(day, shifts))

  // Only shifts of listed assignments count towards the week, like the server (shifts belong to assignments).
  const ids = new Set(assignments.map((a) => a.id))
  const planned = storeTotalHours(shifts.filter((shift) => ids.has(shift.assignmentId)))
  return {
    byAssignment,
    byDay,
    week: {
      planned: roundHours(planned),
      contracted: roundHours(contracted),
      difference: roundHours(planned - contracted),
    },
  }
}
