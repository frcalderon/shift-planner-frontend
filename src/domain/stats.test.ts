import { describe, expect, it } from 'vitest'
import { daysOff, workedDays, hoursPerDay, storeHoursPerDay, weekHours, storeTotalHours, computeWeekStats } from './stats'
import type { DayOfWeek, Shift } from './types'

function shift(partial: Partial<Shift>): Shift {
  return { id: 't', assignmentId: 'w', version: 0, day: 1, start: 0, end: 0, ...partial }
}

const shifts: Shift[] = [
  shift({ id: '1', assignmentId: 'ana', day: 1, start: 570, end: 840 }), // 4.5h Monday
  shift({ id: '2', assignmentId: 'ana', day: 2, start: 600, end: 1020 }), // 7h Tuesday
  shift({ id: '3', assignmentId: 'ana', day: 2, start: 1020, end: 1080 }), // 1h Tuesday (split)
  shift({ id: '4', assignmentId: 'bea', day: 3, start: 600, end: 960 }), // 6h Wednesday
]

describe('weekHours', () => {
  it('sums the hours of all of the worker\'s shifts', () => {
    expect(weekHours('ana', shifts)).toBeCloseTo(4.5 + 7 + 1)
    expect(weekHours('bea', shifts)).toBeCloseTo(6)
  })

  it('returns 0 for a worker with no shifts', () => {
    expect(weekHours('cris', shifts)).toBe(0)
  })
})

describe('workedDays / daysOff', () => {
  it('counts distinct days, not shifts', () => {
    expect(workedDays('ana', shifts)).toBe(2) // Monday and Tuesday, even though Tuesday has 2 shifts
    expect(daysOff('ana', shifts)).toBe(5)
  })

  it('a worker with no shifts has all 7 days off', () => {
    expect(workedDays('cris', shifts)).toBe(0)
    expect(daysOff('cris', shifts)).toBe(7)
  })
})

describe('hoursPerDay', () => {
  it('sums only that day\'s shifts (includes a split shift)', () => {
    expect(hoursPerDay('ana', 2, shifts)).toBeCloseTo(8)
    expect(hoursPerDay('ana', 3, shifts)).toBe(0)
  })
})

describe('store totals', () => {
  it('storeTotalHours sums all workers', () => {
    expect(storeTotalHours(shifts)).toBeCloseTo(4.5 + 7 + 1 + 6)
  })

  it('storeHoursPerDay sums all workers for that day', () => {
    expect(storeHoursPerDay(2, shifts)).toBeCloseTo(8)
    expect(storeHoursPerDay(3, shifts)).toBeCloseTo(6)
  })
})

describe('computeWeekStats', () => {
  const sh = (id: string, assignmentId: string, day: DayOfWeek, start: number, end: number) =>
    shift({ id, assignmentId, day, start, end })

  it('is all zero for an empty week', () => {
    const stats = computeWeekStats({ assignments: [{ id: 'a', contractedHours: 20 }], shifts: [] })
    expect(stats.byAssignment.a).toEqual({ planned: 0, contracted: 20, difference: -20, daysWorked: 0, daysOff: 7 })
    expect(Object.values(stats.byDay)).toEqual([0, 0, 0, 0, 0, 0, 0])
    expect(stats.week).toEqual({ planned: 0, contracted: 20, difference: -20 })
  })

  it('handles no assignments', () => {
    expect(computeWeekStats({ assignments: [], shifts: [] }).week).toEqual({ planned: 0, contracted: 0, difference: 0 })
  })

  it('counts a split shift as one worked day and sums its hours', () => {
    const stats = computeWeekStats({
      assignments: [{ id: 'a', contractedHours: 8 }],
      shifts: [sh('1', 'a', 1, 540, 780), sh('2', 'a', 1, 900, 1140)],
    })
    expect(stats.byAssignment.a).toEqual({ planned: 8, contracted: 8, difference: 0, daysWorked: 1, daysOff: 6 })
    expect(stats.byDay[1]).toBe(8)
  })

  it('computes daysOff as 7 - daysWorked regardless of closed store days', () => {
    // Nothing here knows the schedule: a worker with shifts on 6 days has 1 day off even if 2 days are closed.
    const shifts = [1, 2, 3, 4, 5, 6].map((d) => sh(`s${d}`, 'a', d as DayOfWeek, 600, 660))
    expect(computeWeekStats({ assignments: [{ id: 'a', contractedHours: 6 }], shifts }).byAssignment.a.daysOff).toBe(1)
  })

  it('rounds to 2 decimals and keeps the sign of the difference', () => {
    const stats = computeWeekStats({
      assignments: [{ id: 'a', contractedHours: 37.333 }],
      shifts: [sh('1', 'a', 1, 540, 855)], // 5.25 h
    })
    expect(stats.byAssignment.a.contracted).toBe(37.33)
    expect(stats.byAssignment.a.difference).toBe(-32.08)
    expect(stats.week.difference).toBe(-32.08)
    const over = computeWeekStats({ assignments: [{ id: 'a', contractedHours: 4 }], shifts: [sh('1', 'a', 1, 540, 855)] })
    expect(over.byAssignment.a.difference).toBe(1.25)
  })

  it('aggregates per day and per week across assignments', () => {
    const stats = computeWeekStats({
      assignments: [
        { id: 'a', contractedHours: 10 },
        { id: 'b', contractedHours: 5 },
      ],
      shifts: [sh('1', 'a', 1, 540, 780), sh('2', 'b', 1, 600, 660), sh('3', 'b', 3, 600, 720)],
    })
    expect(stats.byDay[1]).toBe(5)
    expect(stats.byDay[3]).toBe(2)
    expect(stats.week).toEqual({ planned: 7, contracted: 15, difference: -8 })
  })
})
