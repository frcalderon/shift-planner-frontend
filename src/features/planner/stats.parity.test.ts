import { describe, expect, it } from 'vitest'
import { weekPlanFromWire } from '../../api/mappers'
import { roundHours } from '../../domain/hours'
import { computeWeekStats } from '../../domain/stats'
import { DAYS_OF_WEEK } from '../../domain/types'
import { CLOSED_ALL_WEEK_DAYS, defaultAssignments, makeAssignment, makeOverview, makeShift } from './test/fixtures'

const split = makeAssignment({
  id: 'x1',
  employeeId: 'e1',
  employeeName: 'Split',
  contractedHours: 37.33,
  shifts: [
    makeShift({ id: 'a', assignmentId: 'x1', dayOfWeek: 3, startTime: '09:00', endTime: '12:15' }),
    makeShift({ id: 'b', assignmentId: 'x1', dayOfWeek: 3, startTime: '16:00', endTime: '20:00' }),
    makeShift({ id: 'c', assignmentId: 'x1', dayOfWeek: 7, startTime: '10:00', endTime: '12:00' }),
  ],
})

// The server computes these values; the fixtures encode them. Local stats must match them.
const fixtures = {
  'default week': makeOverview(),
  'empty week': makeOverview({ assignments: [] }),
  'assignments without shifts': makeOverview({
    assignments: [makeAssignment({ id: 'z', employeeId: 'e9', employeeName: 'Zed', contractedHours: 12.5 })],
  }),
  'split shift and fractional contract (shifts on a closed Sunday)': makeOverview({ assignments: [split] }),
  'closed store days with shifts elsewhere': makeOverview({
    assignments: defaultAssignments(),
    schedule: { days: CLOSED_ALL_WEEK_DAYS.map((d) => (d.dayOfWeek === 1 ? { ...d, closed: false, opensAt: '09:00', closesAt: '20:00' } : d)) },
  }),
}

describe('computeWeekStats server parity', () => {
  for (const [name, overview] of Object.entries(fixtures)) {
    it(`matches the server values: ${name}`, () => {
      const plan = weekPlanFromWire(overview)
      const stats = computeWeekStats(plan)
      for (const assignment of plan.assignments) {
        const local = stats.byAssignment[assignment.id]
        const server = assignment.server
        expect(local.planned).toBe(roundHours(server.planned))
        expect(local.contracted).toBe(roundHours(server.contracted))
        expect(local.difference).toBe(roundHours(server.difference))
        expect(local.daysWorked).toBe(server.daysWorked)
        expect(local.daysOff).toBe(server.daysOff)
      }
      for (const day of DAYS_OF_WEEK) expect(stats.byDay[day]).toBe(roundHours(plan.serverTotals.days[day]))
      expect(stats.week.planned).toBe(roundHours(plan.serverTotals.planned))
      expect(stats.week.contracted).toBe(roundHours(plan.serverTotals.contracted))
      expect(stats.week.difference).toBe(roundHours(plan.serverTotals.difference))
    })
  }
})
