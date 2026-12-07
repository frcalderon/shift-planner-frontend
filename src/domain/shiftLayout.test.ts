import { describe, expect, it } from 'vitest'
import { calculateShiftLayout } from './shiftLayout'
import type { Shift } from './types'

const h = (hours: number) => hours * 60

function shift(id: string, startHour: number, endHour: number, assignmentId = 'w1'): Shift {
  return { id, assignmentId, version: 0, day: 1, start: h(startHour), end: h(endHour) }
}

function layoutOf(shifts: Shift[]) {
  return Object.fromEntries(calculateShiftLayout(shifts).map(({ shift, left, width }) => [shift.id, { left, width }]))
}

describe('calculateShiftLayout', () => {
  it('returns an empty layout for no shifts', () => {
    expect(calculateShiftLayout([])).toEqual([])
  })

  it('gives a single shift the full width', () => {
    expect(layoutOf([shift('a', 9, 12)])).toEqual({ a: { left: 0, width: 100 } })
  })

  it('gives non-overlapping shifts the full width each', () => {
    expect(layoutOf([shift('a', 9, 12), shift('b', 13, 17)])).toEqual({
      a: { left: 0, width: 100 },
      b: { left: 0, width: 100 },
    })
  })

  it('does not treat touching shifts as overlapping ([start, end))', () => {
    expect(layoutOf([shift('a', 9, 12), shift('b', 12, 18)])).toEqual({
      a: { left: 0, width: 100 },
      b: { left: 0, width: 100 },
    })
  })

  it('splits two overlapping shifts into two columns', () => {
    expect(layoutOf([shift('a', 9, 13), shift('b', 11, 15)])).toEqual({
      a: { left: 0, width: 50 },
      b: { left: 50, width: 50 },
    })
  })

  it('sorts by start regardless of input order', () => {
    expect(layoutOf([shift('b', 11, 15), shift('a', 9, 13)])).toEqual({
      a: { left: 0, width: 50 },
      b: { left: 50, width: 50 },
    })
  })

  it('reuses a column when a later shift starts after the previous one ends', () => {
    // A 9-12, B 10-14, C 13-17: A and C are chained through B but can share a column.
    expect(layoutOf([shift('a', 9, 12), shift('b', 10, 14), shift('c', 13, 17)])).toEqual({
      a: { left: 0, width: 50 },
      b: { left: 50, width: 50 },
      c: { left: 0, width: 50 },
    })
  })

  it('uses three columns when three shifts overlap at once', () => {
    const layout = layoutOf([shift('a', 9, 17), shift('b', 10, 14), shift('c', 11, 13)])
    expect(layout.a).toEqual({ left: 0, width: 100 / 3 })
    expect(layout.b.left).toBeCloseTo(100 / 3)
    expect(layout.c.left).toBeCloseTo(200 / 3)
    expect(layout.c.width).toBeCloseTo(100 / 3)
  })

  it('lays out split shifts (morning and afternoon) independently from an overlapping group', () => {
    const layout = layoutOf([shift('am', 8, 12), shift('pm', 14, 18), shift('x', 15, 19, 'w2'), shift('y', 8, 10, 'w2')])
    // Ties on start are broken by the earlier end, so the shorter shift takes the first column.
    expect(layout.y).toEqual({ left: 0, width: 50 })
    expect(layout.am).toEqual({ left: 50, width: 50 })
    expect(layout.pm).toEqual({ left: 0, width: 50 })
    expect(layout.x).toEqual({ left: 50, width: 50 })
  })

  it('keeps one result per shift', () => {
    const shifts = [shift('a', 9, 12), shift('b', 10, 14), shift('c', 16, 18)]
    expect(calculateShiftLayout(shifts).map((entry) => entry.shift.id).sort()).toEqual(['a', 'b', 'c'])
  })
})
