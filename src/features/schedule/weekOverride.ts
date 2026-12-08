import { DAY_NAME } from '../../domain/types'
import type { DayOfWeek, Minutes } from '../../domain/types'
import { formatTime } from '../../domain/time'
import type { WeekPlan } from '../../domain/weekPlan'

/** How the opening hours of a week came about: the store's default hours, or hours set for this week only. */
export type ScheduleSource = WeekPlan['scheduleSource']

export type ScheduleBadge = { label: string; tone: 'neutral' | 'highlight' }

export function scheduleBadge(source: ScheduleSource): ScheduleBadge {
  return source === 'OVERRIDE'
    ? { label: 'Custom hours (this week)', tone: 'highlight' }
    : { label: 'Default hours', tone: 'neutral' }
}

export type OutOfHoursShift = {
  shiftId: string
  employeeName: string
  day: DayOfWeek
  start: Minutes
  end: Minutes
}

/** Shifts that are not fully inside the opening hours of their day (or fall on a closed day), by day and start. */
export function shiftsOutsideHours(plan: Pick<WeekPlan, 'schedule' | 'shifts' | 'assignments'>): OutOfHoursShift[] {
  const names = new Map(plan.assignments.map((assignment) => [assignment.id, assignment.employeeName]))
  return plan.shifts
    .filter((shift) => {
      const hours = plan.schedule[shift.day]
      return hours.closed || shift.start < hours.opens || shift.end > hours.closes
    })
    .map((shift) => ({
      shiftId: shift.id,
      employeeName: names.get(shift.assignmentId) ?? 'Unknown employee',
      day: shift.day,
      start: shift.start,
      end: shift.end,
    }))
    .sort((a, b) => a.day - b.day || a.start - b.start || a.employeeName.localeCompare(b.employeeName))
}

/** "Ana Lopez, Wednesday 09:00–13:00". */
export function describeOutOfHoursShift(shift: OutOfHoursShift): string {
  return `${shift.employeeName}, ${DAY_NAME[shift.day]} ${formatTime(shift.start)}–${formatTime(shift.end)}`
}
