import { describe, expect, it } from 'vitest'
import type { DayHours, WeekAssignmentOverview, WeekOverview } from '../../api/types'
import { weekPlanFromWire } from '../../api/mappers'
import { computeWeekStats } from '../../domain/stats'
import { CLOSED_ALL_WEEK_DAYS, makeAssignment, makeOverview, makeShift } from './test/fixtures'

// Every number below is a LITERAL server value (the first case is the OpenAPI example; the others are computed
// by hand). Nothing is derived with the code under test, so these tests can fail if the semantics drift.

const days = (hours: Partial<Record<number, number>>) =>
  [1, 2, 3, 4, 5, 6, 7].map((dayOfWeek) => ({ dayOfWeek, plannedHours: hours[dayOfWeek] ?? 0 }))

function literalAssignment(
  a: Pick<WeekAssignmentOverview, 'id' | 'employeeId' | 'employeeName' | 'contractedHours' | 'plannedHours' | 'difference' | 'daysWorked' | 'daysOff'> & {
    shifts: ReturnType<typeof makeShift>[]
  },
) {
  return makeAssignment(a)
}

const sh = (id: string, assignmentId: string, dayOfWeek: number, startTime: string, endTime: string) =>
  makeShift({ id, assignmentId, dayOfWeek, startTime, endTime })

const mondayOnly: DayHours[] = CLOSED_ALL_WEEK_DAYS.map((d) =>
  d.dayOfWeek === 1 ? { ...d, closed: false, opensAt: '09:00', closesAt: '20:00' } : d,
)

const cases: Record<string, WeekOverview> = {
  'OpenAPI example (two shifts on one day, short of the contract)': makeOverview({
    assignments: [
      literalAssignment({
        id: 'x', employeeId: 'e', employeeName: 'Ana Lopez',
        contractedHours: 10, plannedHours: 8, difference: -2, daysWorked: 1, daysOff: 6,
        shifts: [sh('s1', 'x', 1, '09:00', '13:00'), sh('s2', 'x', 1, '17:00', '21:00')],
      }),
    ],
    totals: { days: days({ 1: 8 }), plannedHours: 8, contractedHours: 10, difference: -2 },
  }),
  'split shift, a second day and a fractional contract': makeOverview({
    assignments: [
      literalAssignment({
        id: 'x', employeeId: 'e', employeeName: 'Split',
        contractedHours: 37.33, plannedHours: 9.25, difference: -28.08, daysWorked: 2, daysOff: 5,
        shifts: [sh('a', 'x', 3, '09:00', '12:15'), sh('b', 'x', 3, '16:00', '20:00'), sh('c', 'x', 7, '10:00', '12:00')],
      }),
    ],
    totals: { days: days({ 3: 7.25, 7: 2 }), plannedHours: 9.25, contractedHours: 37.33, difference: -28.08 },
  }),
  'closed store days: daysOff is still 7 - daysWorked': makeOverview({
    schedule: { days: mondayOnly },
    assignments: [
      literalAssignment({
        id: 'x', employeeId: 'e', employeeName: 'Ana',
        contractedHours: 20, plannedHours: 4, difference: -16, daysWorked: 1, daysOff: 6,
        shifts: [sh('a', 'x', 1, '09:00', '13:00')],
      }),
    ],
    totals: { days: days({ 1: 4 }), plannedHours: 4, contractedHours: 20, difference: -16 },
  }),
  'over the contract and an unplanned employee': makeOverview({
    assignments: [
      literalAssignment({
        id: 'x', employeeId: 'e', employeeName: 'Ana',
        contractedHours: 4, plannedHours: 5.25, difference: 1.25, daysWorked: 1, daysOff: 6,
        shifts: [sh('a', 'x', 2, '09:00', '14:15')],
      }),
      literalAssignment({
        id: 'y', employeeId: 'f', employeeName: 'Ben',
        contractedHours: 12.5, plannedHours: 0, difference: -12.5, daysWorked: 0, daysOff: 7,
        shifts: [],
      }),
    ],
    totals: { days: days({ 2: 5.25 }), plannedHours: 5.25, contractedHours: 16.5, difference: -11.25 },
  }),
  'empty week': makeOverview({
    assignments: [],
    totals: { days: days({}), plannedHours: 0, contractedHours: 0, difference: 0 },
  }),
}

describe('computeWeekStats against literal server values', () => {
  for (const [name, overview] of Object.entries(cases)) {
    it(name, () => {
      const plan = weekPlanFromWire(overview)
      const stats = computeWeekStats(plan)
      for (const assignment of overview.assignments) {
        expect(stats.byAssignment[assignment.id]).toEqual({
          planned: assignment.plannedHours,
          contracted: assignment.contractedHours,
          difference: assignment.difference,
          daysWorked: assignment.daysWorked,
          daysOff: assignment.daysOff,
        })
      }
      expect(Object.keys(stats.byAssignment)).toHaveLength(overview.assignments.length)
      for (const total of overview.totals.days) expect(stats.byDay[total.dayOfWeek as 1]).toBe(total.plannedHours)
      expect(stats.week).toEqual({
        planned: overview.totals.plannedHours,
        contracted: overview.totals.contractedHours,
        difference: overview.totals.difference,
      })
    })
  }
})
