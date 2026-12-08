import { describe, expect, it } from 'vitest'
import { isClosedAllWeek, shiftsOf } from '../domain/weekPlan'
import { CLOSED_ALL_WEEK_DAYS, makeAssignment, makeOverview, makeShift } from '../features/planner/test/fixtures'
import { calendarDateFromWire, ContractError, weekPlanFromWire } from './mappers'

describe('calendarDateFromWire', () => {
  it('parses a yyyy-MM-dd date', () => {
    expect(calendarDateFromWire('2026-12-07')).toEqual({ year: 2026, month: 12, day: 7 })
  })

  it.each(['2026-13-01', '2026-02-30', '2026-1-1', '', 'tomorrow'])('rejects %j', (value) => {
    expect(() => calendarDateFromWire(value)).toThrow(ContractError)
  })
})

describe('weekPlanFromWire', () => {
  it('maps the overview to domain data and flattens the shifts', () => {
    const plan = weekPlanFromWire(makeOverview())
    expect(plan.week).toEqual({ year: 2026, week: 50 })
    expect(plan.startDate).toEqual({ year: 2026, month: 12, day: 7 })
    expect(plan.endDate).toEqual({ year: 2026, month: 12, day: 13 })
    expect(plan.scheduleSource).toBe('DEFAULT')
    expect(plan.schedule[1]).toEqual({ closed: false, opens: 540, closes: 1260 })
    expect(plan.schedule[7]).toEqual({ closed: true })
    expect(plan.assignments.map((a) => a.employeeName)).toEqual(['Ana Lopez', 'Ben Ortiz'])
    expect(plan.shifts.map((s) => s.id)).toEqual(['sh1', 'sh2', 'sh3'])
    expect(plan.shifts[0]).toEqual({ id: 'sh1', assignmentId: 'a1', day: 1, start: 540, end: 780, version: 0 })
    expect(plan.serverTotals.days[1]).toBe(8)
    expect(plan.serverTotals.planned).toBe(12)
    expect(plan.assignments[0].server).toMatchObject({ planned: 8, contracted: 40, difference: -32, daysWorked: 1, daysOff: 6 })
    expect(plan.closed).toBe(false)
  })

  it('keeps the OVERRIDE source and the closure data', () => {
    const plan = weekPlanFromWire(
      makeOverview({ schedule: { source: 'OVERRIDE' }, closed: true, closedAt: '2026-12-14T10:00:00Z', closedBy: 'admin' }),
    )
    expect(plan.scheduleSource).toBe('OVERRIDE')
    expect(plan.closed).toBe(true)
    expect(plan.closedBy).toBe('admin')
  })

  it('carries the publication data', () => {
    const plan = weekPlanFromWire(
      makeOverview({
        published: true,
        publishedAt: '2026-12-01T10:00:00Z',
        publishedBy: 'manager',
        changedSincePublication: true,
        removedEmployees: [{ employeeId: 'e9', employeeName: 'Marta Gil' }],
      }),
    )
    expect(plan.published).toBe(true)
    expect(plan.publishedAt).toBe('2026-12-01T10:00:00Z')
    expect(plan.publishedBy).toBe('manager')
    expect(plan.changedSincePublication).toBe(true)
    expect(plan.removedEmployees).toEqual([{ employeeId: 'e9', employeeName: 'Marta Gil' }])
    expect(plan.assignments[0].changedSincePublication).toBe(false)
    const unpublished = weekPlanFromWire(makeOverview())
    expect(unpublished).toMatchObject({ published: false, publishedAt: null, publishedBy: null, removedEmployees: [] })
  })

  it('throws ContractError on a malformed time', () => {
    const bad = makeOverview({
      assignments: [
        makeAssignment({
          id: 'a1',
          employeeId: 'e1',
          employeeName: 'Ana',
          shifts: [makeShift({ id: 's', assignmentId: 'a1', startTime: '9am' })],
        }),
      ],
    })
    expect(() => weekPlanFromWire(bad)).toThrow(ContractError)
  })

  it('throws ContractError when the schedule does not have 7 days', () => {
    const bad = makeOverview({ schedule: { days: CLOSED_ALL_WEEK_DAYS.slice(0, 6) } })
    expect(() => weekPlanFromWire(bad)).toThrow(ContractError)
  })
})

describe('weekPlan helpers', () => {
  it('selects the shifts of one assignment and day', () => {
    const plan = weekPlanFromWire(makeOverview())
    expect(shiftsOf(plan, 'a1', 1).map((s) => s.id)).toEqual(['sh1', 'sh2'])
    expect(shiftsOf(plan, 'a1', 2)).toEqual([])
    expect(shiftsOf(plan, 'a2', 1)).toEqual([])
  })

  it('detects a schedule that is closed all week', () => {
    expect(isClosedAllWeek(weekPlanFromWire(makeOverview({ schedule: { days: CLOSED_ALL_WEEK_DAYS } })).schedule)).toBe(true)
    expect(isClosedAllWeek(weekPlanFromWire(makeOverview()).schedule)).toBe(false)
  })
})
