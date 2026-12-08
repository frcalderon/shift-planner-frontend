import { describe, expect, it } from 'vitest'
import { closurePreview, hasWeekEnded } from './closeWeek'
import type { Shift } from './types'

describe('hasWeekEnded', () => {
  const at = (iso: string) => new Date(`${iso}T12:00:00`)

  it('is false for the current week, even on its Sunday', () => {
    expect(hasWeekEnded({ year: 2026, week: 50 }, at('2026-12-07'))).toBe(false)
    expect(hasWeekEnded({ year: 2026, week: 50 }, at('2026-12-13'))).toBe(false)
  })

  it('is true from the Monday after the week', () => {
    expect(hasWeekEnded({ year: 2026, week: 50 }, at('2026-12-14'))).toBe(true)
  })

  it('is false for future weeks and true for past ones', () => {
    expect(hasWeekEnded({ year: 2026, week: 51 }, at('2026-12-08'))).toBe(false)
    expect(hasWeekEnded({ year: 2026, week: 49 }, at('2026-12-08'))).toBe(true)
  })

  it('crosses the ISO year boundary: 2026-W53 runs 28 Dec 2026 - 3 Jan 2027', () => {
    expect(hasWeekEnded({ year: 2026, week: 53 }, at('2027-01-01'))).toBe(false)
    expect(hasWeekEnded({ year: 2026, week: 53 }, at('2027-01-04'))).toBe(true)
    expect(hasWeekEnded({ year: 2026, week: 52 }, at('2027-01-01'))).toBe(true)
  })

  it('keeps 2027-W01 open while now is still in 2026-W53 (late December 2026)', () => {
    expect(hasWeekEnded({ year: 2027, week: 1 }, at('2026-12-30'))).toBe(false)
    expect(hasWeekEnded({ year: 2026, week: 53 }, at('2026-12-30'))).toBe(false)
    expect(hasWeekEnded({ year: 2026, week: 52 }, at('2026-12-30'))).toBe(true)
  })

  it('ends 2026-W53 once now is in 2027-W01, and handles a 52-week year', () => {
    expect(hasWeekEnded({ year: 2026, week: 53 }, at('2027-01-04'))).toBe(true)
    // 2025 has 52 weeks: 2025-W52 ends on 2025-12-28, and 2025-12-29 is already 2026-W01.
    expect(hasWeekEnded({ year: 2025, week: 52 }, at('2025-12-28'))).toBe(false)
    expect(hasWeekEnded({ year: 2025, week: 52 }, at('2025-12-29'))).toBe(true)
  })

  it('uses the ISO week-based year for late December days that belong to week 1 of the next year', () => {
    // 2024-12-30 is in 2025-W01.
    expect(hasWeekEnded({ year: 2024, week: 52 }, at('2024-12-30'))).toBe(true)
    expect(hasWeekEnded({ year: 2025, week: 1 }, at('2024-12-30'))).toBe(false)
  })
})

describe('closurePreview', () => {
  const shift = (assignmentId: string, start: number, end: number): Shift => ({
    id: `${assignmentId}-${start}`,
    assignmentId,
    day: 1,
    start,
    end,
    version: 0,
  })

  it('lists only employees whose difference is not zero, with sign', () => {
    const rows = closurePreview({
      assignments: [
        { id: 'a1', employeeId: 'e1', employeeName: 'Ana', contractedHours: 8 },
        { id: 'a2', employeeId: 'e2', employeeName: 'Ben', contractedHours: 4 },
        { id: 'a3', employeeId: 'e3', employeeName: 'Eva', contractedHours: 6 },
      ],
      shifts: [shift('a1', 540, 1050), shift('a2', 540, 780), shift('a3', 540, 840)],
    })
    expect(rows.map((r) => r.employeeName)).toEqual(['Ana', 'Eva'])
    expect(rows[0]).toMatchObject({ planned: 8.5, contracted: 8, difference: 0.5 })
    expect(rows[1]).toMatchObject({ planned: 5, contracted: 6, difference: -1 })
  })

  it('treats a sub-cent difference as exact', () => {
    const rows = closurePreview({
      assignments: [{ id: 'a1', employeeId: 'e1', employeeName: 'Ana', contractedHours: 4.001 }],
      shifts: [shift('a1', 540, 780)],
    })
    expect(rows).toEqual([])
  })

  it('is empty without assignments', () => {
    expect(closurePreview({ assignments: [], shifts: [] })).toEqual([])
  })
})
