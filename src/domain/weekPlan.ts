import type { CalendarDate, IsoWeek } from './isoWeek'
import type { DayOfWeek, Hours, Shift, WeeklyHours } from './types'

/** Stats the server computed for one assignment. They go stale during local edits, so the UI does not render them. */
export type AssignmentServerStats = {
  planned: Hours
  contracted: Hours
  difference: Hours
  daysWorked: number
  daysOff: number
}

export type PlannerAssignment = {
  id: string
  employeeId: string
  employeeName: string
  contractedHours: Hours
  version: number
  changedSincePublication: boolean
  server: AssignmentServerStats
}

export type WeekServerTotals = {
  days: Record<DayOfWeek, Hours>
  planned: Hours
  contracted: Hours
  difference: Hours
}

/** The week overview in domain terms (minutes, ISO days). The single source of the planner page. */
export type WeekPlan = {
  storeId: string
  week: IsoWeek
  startDate: CalendarDate
  endDate: CalendarDate
  schedule: WeeklyHours
  scheduleSource: 'DEFAULT' | 'OVERRIDE'
  assignments: PlannerAssignment[]
  /** Shifts of all assignments, flattened (each carries its `assignmentId`). */
  shifts: Shift[]
  serverTotals: WeekServerTotals
  closed: boolean
  closedAt: string | null
  closedBy: string | null
  published: boolean
  publishedAt: string | null
  publishedBy: string | null
  changedSincePublication: boolean
  /** Employees that were in the published plan and are no longer assigned. */
  removedEmployees: { employeeId: string; employeeName: string }[]
}

/** Shifts of one assignment on one day. */
export function shiftsOf(plan: Pick<WeekPlan, 'shifts'>, assignmentId: string, day: DayOfWeek): Shift[] {
  return plan.shifts.filter((shift) => shift.assignmentId === assignmentId && shift.day === day)
}

/** True when no day of the effective schedule is open (no default hours configured, for instance). */
export function isClosedAllWeek(schedule: WeeklyHours): boolean {
  return Object.values(schedule).every((hours) => hours.closed)
}
