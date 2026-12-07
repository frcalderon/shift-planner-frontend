import { minutesToHours } from './hours'
import { DAYS_OF_WEEK } from './types'
import type { DayOfWeek, Shift } from './types'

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
