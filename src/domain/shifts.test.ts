import { describe, expect, it } from 'vitest'
import {
  clipToStore,
  isOnGrid,
  overlaps,
  planShiftMerge,
  touchesOrOverlaps,
  validateShift,
} from './shifts'
import type { DayHours, Shift } from './types'

function shift(partial: Partial<Shift>): Shift {
  return { id: 't', assignmentId: 'w', version: 0, day: 1, start: 0, end: 0, ...partial }
}

describe('isOnGrid', () => {
  it('accepts integer multiples of 15', () => {
    expect(isOnGrid(0)).toBe(true)
    expect(isOnGrid(570)).toBe(true)
    expect(isOnGrid(1425)).toBe(true)
    expect(isOnGrid(575)).toBe(false)
    expect(isOnGrid(570.5)).toBe(false)
  })

})

describe('validateShift', () => {
  it('requires start < end', () => {
    expect(validateShift({ start: 570, end: 600 })).toBe(true)
    expect(validateShift({ start: 600, end: 600 })).toBe(false)
    expect(validateShift({ start: 600, end: 570 })).toBe(false)
  })

  it('requires integer minutes on the 15-minute grid', () => {
    expect(validateShift({ start: 570.5, end: 600 })).toBe(false)
    expect(validateShift({ start: 575, end: 600 })).toBe(false)
    expect(validateShift({ start: 570, end: 610 })).toBe(false)
  })

  it('does not allow reaching 24:00 (max 23:45) or negative starts', () => {
    expect(validateShift({ start: 1380, end: 1425 })).toBe(true)
    expect(validateShift({ start: 1380, end: 1430 })).toBe(false)
    expect(validateShift({ start: 1380, end: 1440 })).toBe(false)
    expect(validateShift({ start: -15, end: 60 })).toBe(false)
    expect(validateShift({ start: 0, end: 15 })).toBe(true)
  })
})

describe('overlaps / touchesOrOverlaps', () => {
  const a = { start: 540, end: 600 }
  const b = { start: 600, end: 660 }

  it('treats ranges as half-open: touching ranges do not overlap', () => {
    expect(overlaps(a, b)).toBe(false)
    expect(overlaps(b, a)).toBe(false)
    expect(overlaps(a, { start: 599, end: 660 })).toBe(true)
  })

  it('treats touching ranges as mergeable', () => {
    expect(touchesOrOverlaps(a, b)).toBe(true)
    expect(touchesOrOverlaps(b, a)).toBe(true)
    expect(touchesOrOverlaps(a, { start: 601, end: 660 })).toBe(false)
  })
})

describe('clipToStore', () => {
  const open: DayHours = { closed: false, opens: 570, closes: 1260 }
  const closed: DayHours = { closed: true }

  it('returns null if the day is closed', () => {
    expect(clipToStore({ start: 600, end: 700 }, closed)).toBeNull()
  })

  it('leaves unchanged a range already contained in the hours', () => {
    expect(clipToStore({ start: 600, end: 700 }, open)).toEqual({ start: 600, end: 700 })
  })

  it('clips a range that overflows on both sides', () => {
    expect(clipToStore({ start: 0, end: 2000 }, open)).toEqual({ start: 570, end: 1260 })
  })

  it('returns null if the range falls entirely outside the hours', () => {
    expect(clipToStore({ start: 0, end: 100 }, open)).toBeNull()
  })
})

describe('planShiftMerge', () => {
  const a = shift({ id: 'a', start: 540, end: 600 })
  const b = shift({ id: 'b', start: 660, end: 720 })

  it('plans a new shift when nothing is adjacent', () => {
    expect(planShiftMerge([a, b], { start: 780, end: 840 })).toEqual({
      survivorId: null,
      range: { start: 780, end: 840 },
      absorbedIds: [],
    })
  })

  it('plans a new shift when there are no shifts at all', () => {
    expect(planShiftMerge([], { start: 780, end: 840 }).survivorId).toBeNull()
  })

  it('extends the shift the creation touches', () => {
    expect(planShiftMerge([a, b], { start: 600, end: 630 })).toEqual({
      survivorId: 'a',
      range: { start: 540, end: 630 },
      absorbedIds: [],
    })
  })

  it('extends the shift it overlaps', () => {
    expect(planShiftMerge([a, b], { start: 570, end: 630 })).toEqual({
      survivorId: 'a',
      range: { start: 540, end: 630 },
      absorbedIds: [],
    })
  })

  it('on create bridging two shifts, the earliest survives and absorbs the other', () => {
    expect(planShiftMerge([b, a], { start: 600, end: 660 })).toEqual({
      survivorId: 'a',
      range: { start: 540, end: 720 },
      absorbedIds: ['b'],
    })
  })

  it('on move/resize the edited shift survives, even if it is not the earliest', () => {
    // b is being resized backwards until it touches a
    expect(planShiftMerge([a, b], { id: 'b', start: 600, end: 720 })).toEqual({
      survivorId: 'b',
      range: { start: 540, end: 720 },
      absorbedIds: ['a'],
    })
  })

  it('ignores the old version of the edited shift', () => {
    expect(planShiftMerge([a, b], { id: 'b', start: 780, end: 840 })).toEqual({
      survivorId: 'b',
      range: { start: 780, end: 840 },
      absorbedIds: [],
    })
  })

  it('follows a transitive chain regardless of input order', () => {
    const c = shift({ id: 'c', start: 600, end: 660 })
    const d = shift({ id: 'd', start: 720, end: 780 })
    // candidate touches only d; d -> via 660..720 candidate -> b -> c -> a
    expect(planShiftMerge([d, c, b, a], { start: 690, end: 720 })).toEqual({
      survivorId: 'a',
      range: { start: 540, end: 780 },
      absorbedIds: ['c', 'b', 'd'],
    })
  })

  it('does not touch shifts that are separated by a gap', () => {
    const plan = planShiftMerge([a, b], { start: 615, end: 645 })
    expect(plan.survivorId).toBeNull()
    expect(plan.absorbedIds).toEqual([])
  })
})
