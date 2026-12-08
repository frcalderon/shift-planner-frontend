import { describe, expect, it } from 'vitest'
import { ApiError } from '../../api/errors'
import type { Shift } from '../../domain/types'
import { conflictShiftIds, groupConflicts, shortId, type ConflictEntry } from './scheduleConflicts'

const shift = (id: string, day: Shift['day'], start: number, end: number): Shift => ({ id, assignmentId: 'a', day, start, end, version: 0 })
const entry = (id: string, shiftValue: Shift | null, week?: { year: number; week: number }): ConflictEntry => ({ id, shift: shiftValue, week })

describe('conflictShiftIds', () => {
  const conflict = (extras: Record<string, unknown>) => new ApiError({ status: 409, code: 'SCHEDULE_CONFLICTS_WITH_SHIFTS', extras })

  it('reads the shift ids of the conflict', () => {
    expect(conflictShiftIds(conflict({ shiftIds: ['a', 'b'] }))).toEqual(['a', 'b'])
  })

  it('keeps only string ids and drops duplicates', () => {
    expect(conflictShiftIds(conflict({ shiftIds: ['a', 3, null, 'b', 'a'] }))).toEqual(['a', 'b'])
  })

  it('is null for a missing, malformed or empty list', () => {
    expect(conflictShiftIds(conflict({}))).toBeNull()
    expect(conflictShiftIds(conflict({ shiftIds: 'a' }))).toBeNull()
    expect(conflictShiftIds(conflict({ shiftIds: [] }))).toBeNull()
    expect(conflictShiftIds(conflict({ shiftIds: [1, null] }))).toBeNull()
  })

  it('is null for any other error', () => {
    expect(conflictShiftIds(new ApiError({ status: 409, code: 'WEEK_CLOSED' }))).toBeNull()
    expect(conflictShiftIds(new Error('boom'))).toBeNull()
  })
})

describe('groupConflicts', () => {
  it('sorts by day and start and puts unresolved shifts last, by id', () => {
    const groups = groupConflicts([
      entry('z', null),
      entry('a', null),
      entry('s3', shift('s3', 2, 540, 600)),
      entry('s2', shift('s2', 1, 900, 960)),
      entry('s1', shift('s1', 1, 540, 600)),
    ])
    expect(groups).toHaveLength(1)
    expect(groups[0].week).toBeNull()
    expect(groups[0].entries.map((item) => item.id)).toEqual(['s1', 's2', 's3', 'a', 'z'])
  })

  it('groups by week in chronological order, weeks without data last', () => {
    const groups = groupConflicts([
      entry('c', shift('c', 1, 0, 60), { year: 2027, week: 1 }),
      entry('b', shift('b', 3, 0, 60), { year: 2026, week: 52 }),
      entry('a', shift('a', 1, 0, 60), { year: 2026, week: 52 }),
      entry('x', null),
    ])
    expect(groups.map((group) => group.week)).toEqual([{ year: 2026, week: 52 }, { year: 2027, week: 1 }, null])
    expect(groups[0].entries.map((item) => item.id)).toEqual(['a', 'b'])
  })

  it('does not modify its input', () => {
    const input = [entry('b', null), entry('a', null)]
    groupConflicts(input)
    expect(input.map((item) => item.id)).toEqual(['b', 'a'])
  })
})

describe('shortId', () => {
  it('keeps the first 8 characters', () => {
    expect(shortId('0198f2f3-8e4a-7b15')).toBe('0198f2f3')
  })
})
