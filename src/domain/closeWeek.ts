import { roundHours } from './hours'
import { computeWeekStats } from './stats'
import { compareIsoWeeks, currentIsoWeek, type IsoWeek } from './isoWeek'
import type { Hours, Shift } from './types'

/**
 * True once the Sunday of `week` has passed, i.e. the current ISO week is a later one. UX only (the backend decides
 * in the application time zone and answers 409 WEEK_NOT_ENDED).
 */
export function hasWeekEnded(week: IsoWeek, now: Date = new Date()): boolean {
  return compareIsoWeeks(currentIsoWeek(now), week) > 0
}

/** One employee whose closing will move the balance. `difference` = planned - contracted (positive: the company owes hours). */
export type ClosurePreviewRow = {
  assignmentId: string
  employeeId: string
  employeeName: string
  planned: Hours
  contracted: Hours
  difference: Hours
}

/**
 * The employees with `difference != 0` (after rounding to 2 decimals), in assignment order, computed from the cached
 * plan. Employees exactly on their contract create no movement and are left out.
 */
export function closurePreview(input: {
  assignments: readonly { id: string; employeeId: string; employeeName: string; contractedHours: Hours }[]
  shifts: Shift[]
}): ClosurePreviewRow[] {
  const stats = computeWeekStats(input)
  return input.assignments.flatMap((assignment) => {
    const s = stats.byAssignment[assignment.id]
    if (roundHours(s.difference) === 0) return []
    return [
      {
        assignmentId: assignment.id,
        employeeId: assignment.employeeId,
        employeeName: assignment.employeeName,
        planned: s.planned,
        contracted: s.contracted,
        difference: s.difference,
      },
    ]
  })
}
