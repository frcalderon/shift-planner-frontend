import { describe, expect, it } from 'vitest'
import { computeWeekStats } from '../../../domain/stats'
import { weekPlanFromWire } from '../../../api/mappers'
import { makeOverview } from '../test/fixtures'
import { planForStats } from './planForStats'

// Ana: Mon 09:00–13:00 and 15:00–19:00 (8 h). Ben: Tue 10:00–14:00. Open Mon–Fri 09:00–21:00, Sunday closed.
const plan = weekPlanFromWire(makeOverview())
const ana = plan.assignments[0].id
const sh1 = plan.shifts.find((s) => s.assignmentId === ana)!

describe('planForStats', () => {
  it('is the cached plan without a preview', () => {
    expect(planForStats(plan, null)).toBe(plan)
  })

  it('adds a painted range to the stats', () => {
    const live = planForStats(plan, { assignmentId: ana, day: 3, range: { start: 600, end: 720 } })
    const stats = computeWeekStats(live)
    expect(stats.byDay[3]).toBe(2)
    expect(stats.byAssignment[ana]).toMatchObject({ planned: 10, daysWorked: 2, daysOff: 5 })
  })

  it('follows a resize and counts merges once', () => {
    const resized = planForStats(plan, { assignmentId: ana, day: 1, shiftId: sh1.id, range: { start: sh1.start, end: 900 } })
    // sh1 now touches sh2 (15:00): they merge into 09:00–19:00.
    expect(computeWeekStats(resized).byDay[1]).toBe(10)
  })

  it('ignores a preview that would be rejected', () => {
    const closedDay = planForStats(plan, { assignmentId: ana, day: 7, range: { start: 600, end: 720 } })
    expect(closedDay.shifts).toBe(plan.shifts)
    const outside = planForStats(plan, { assignmentId: ana, day: 2, range: { start: 60, end: 120 } })
    expect(outside.shifts).toBe(plan.shifts)
    const closedWeek = planForStats({ ...plan, closed: true }, { assignmentId: ana, day: 3, range: { start: 600, end: 720 } })
    expect(closedWeek.shifts).toBe(plan.shifts)
  })
})
