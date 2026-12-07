import { describe, expect, it } from 'vitest'
import {
  ContractError,
  dayHoursFromWire,
  dayHoursToWire,
  dayOfWeekFromWire,
  hoursFromWire,
  hoursToWire,
  isoWeekFromWire,
  shiftFromWire,
  shiftToCreateRequest,
  shiftToUpdateRequest,
  timeFromWire,
  timeToWire,
  weeklyHoursFromWire,
  weeklyHoursToWire,
} from './mappers'
import type { DayHours, Shift } from './types'

// Examples taken from the OpenAPI spec.
const specWeeklyHours: { days: DayHours[] } = {
  days: [
    { dayOfWeek: 1, closed: false, opensAt: '09:00', closesAt: '21:00' },
    { dayOfWeek: 2, closed: false, opensAt: '09:00', closesAt: '21:00' },
    { dayOfWeek: 3, closed: false, opensAt: '09:00', closesAt: '21:00' },
    { dayOfWeek: 4, closed: false, opensAt: '09:00', closesAt: '21:00' },
    { dayOfWeek: 5, closed: false, opensAt: '09:00', closesAt: '21:00' },
    { dayOfWeek: 6, closed: false, opensAt: '10:00', closesAt: '14:30' },
    { dayOfWeek: 7, closed: true, opensAt: null, closesAt: null },
  ],
}

const specShift: Shift = {
  id: '0198f2f3-8e4a-7b15-a3d9-6c0b1e2f7a85',
  assignmentId: '0198f2e1-5d3b-7a42-b6c8-2f9e0a7d1c34',
  dayOfWeek: 1,
  startTime: '09:00',
  endTime: '14:00',
  version: 0,
  createdAt: '2026-10-22T09:15:30.123456Z',
  createdBy: 'system',
  updatedAt: '2026-10-22T09:15:30.123456Z',
  updatedBy: 'system',
}

describe('time', () => {
  it('maps HH:mm to minutes and back', () => {
    expect(timeFromWire('09:00')).toBe(540)
    expect(timeFromWire('23:45')).toBe(1425)
    expect(timeToWire(540)).toBe('09:00')
    expect(timeToWire(0)).toBe('00:00')
    expect(timeToWire(1439)).toBe('23:59')
  })

  it('throws ContractError on malformed times', () => {
    for (const bad of ['9:00', '24:00', '09:60', '', '09:00:00', ' 09:00']) {
      expect(() => timeFromWire(bad)).toThrow(ContractError)
    }
    expect(() => timeFromWire(null as unknown as string)).toThrow(ContractError)
  })

  it('timeToWire rejects non-integers and out-of-range minutes', () => {
    for (const bad of [-1, 1440, 540.5, NaN]) {
      expect(() => timeToWire(bad)).toThrow(ContractError)
    }
  })
})

describe('dayOfWeekFromWire / isoWeekFromWire', () => {
  it('accepts 1..7 only', () => {
    expect(dayOfWeekFromWire(1)).toBe(1)
    expect(dayOfWeekFromWire(7)).toBe(7)
    for (const bad of [0, 8, 1.5, NaN]) {
      expect(() => dayOfWeekFromWire(bad)).toThrow(ContractError)
    }
  })

  it('validates ISO weeks', () => {
    expect(isoWeekFromWire({ year: 2026, week: 53 })).toEqual({ year: 2026, week: 53 })
    expect(() => isoWeekFromWire({ year: 2025, week: 53 })).toThrow(ContractError)
    expect(() => isoWeekFromWire({ year: 2026, week: 0 })).toThrow(ContractError)
  })
})

describe('hours', () => {
  it('maps decimal hours with 2 decimals', () => {
    expect(hoursFromWire(37.5)).toBe(37.5)
    expect(hoursToWire(1 / 3)).toBe(0.33)
    expect(hoursToWire(0.1 + 0.2)).toBe(0.3)
  })

  it('rejects non-finite values', () => {
    expect(() => hoursFromWire(NaN)).toThrow(ContractError)
    expect(() => hoursToWire(Infinity)).toThrow(ContractError)
  })
})

describe('dayHours', () => {
  it('maps an open day to minutes', () => {
    expect(dayHoursFromWire(specWeeklyHours.days[5])).toEqual([6, { closed: false, opens: 600, closes: 870 }])
  })

  it('maps a closed day with null times', () => {
    expect(dayHoursFromWire(specWeeklyHours.days[6])).toEqual([7, { closed: true }])
  })

  it('maps closed: true with stray times to closed', () => {
    const stray = { dayOfWeek: 3, closed: true, opensAt: '09:00', closesAt: '21:00' }
    expect(dayHoursFromWire(stray)).toEqual([3, { closed: true }])
  })

  it('maps closed: true with absent times to closed', () => {
    expect(dayHoursFromWire({ dayOfWeek: 3, closed: true })).toEqual([3, { closed: true }])
  })

  it('fails when an open day misses a time', () => {
    expect(() => dayHoursFromWire({ dayOfWeek: 1, closed: false, closesAt: '21:00' })).toThrow(ContractError)
    expect(() => dayHoursFromWire({ dayOfWeek: 1, closed: false, opensAt: '09:00', closesAt: null })).toThrow(
      ContractError,
    )
  })

  it('fails on a malformed time or day', () => {
    expect(() => dayHoursFromWire({ dayOfWeek: 1, closed: false, opensAt: '9:00', closesAt: '21:00' })).toThrow(
      ContractError,
    )
    expect(() => dayHoursFromWire({ dayOfWeek: 0, closed: true })).toThrow(ContractError)
  })

  it('writes a closed day with null times and an open day with HH:mm', () => {
    expect(dayHoursToWire(7, { closed: true })).toEqual({ dayOfWeek: 7, closed: true, opensAt: null, closesAt: null })
    expect(dayHoursToWire(6, { closed: false, opens: 600, closes: 870 })).toEqual({
      dayOfWeek: 6,
      closed: false,
      opensAt: '10:00',
      closesAt: '14:30',
    })
  })

  it('round-trips every day of the spec example', () => {
    for (const day of specWeeklyHours.days) {
      expect(dayHoursToWire(...dayHoursFromWire(day))).toEqual(day)
    }
  })
})

describe('weeklyHours', () => {
  it('round-trips the spec example, listing Monday to Sunday', () => {
    expect(weeklyHoursToWire(weeklyHoursFromWire(specWeeklyHours))).toEqual(specWeeklyHours)
  })

  it('accepts days in any order', () => {
    const reversed = { days: [...specWeeklyHours.days].reverse() }
    expect(weeklyHoursToWire(weeklyHoursFromWire(reversed))).toEqual(specWeeklyHours)
  })

  it('fails with 6 days', () => {
    expect(() => weeklyHoursFromWire({ days: specWeeklyHours.days.slice(0, 6) })).toThrow(ContractError)
  })

  it('fails with 8 days', () => {
    const days = [...specWeeklyHours.days, specWeeklyHours.days[0]]
    expect(() => weeklyHoursFromWire({ days })).toThrow(ContractError)
  })

  it('fails with a duplicate day', () => {
    const days = [...specWeeklyHours.days.slice(0, 6), specWeeklyHours.days[0]]
    expect(() => weeklyHoursFromWire({ days })).toThrow(/Duplicate day 1/)
  })

  it('fails with dayOfWeek 0 or 8', () => {
    for (const bad of [0, 8]) {
      const days = [...specWeeklyHours.days.slice(0, 6), { dayOfWeek: bad, closed: true }]
      expect(() => weeklyHoursFromWire({ days })).toThrow(ContractError)
    }
  })
})

describe('shifts', () => {
  it('maps the spec ShiftResponse example', () => {
    expect(shiftFromWire(specShift)).toEqual({
      id: specShift.id,
      assignmentId: specShift.assignmentId,
      day: 1,
      start: 540,
      end: 840,
      version: 0,
    })
  })

  it('fails on a malformed shift response', () => {
    expect(() => shiftFromWire({ ...specShift, startTime: '9:00' })).toThrow(ContractError)
    expect(() => shiftFromWire({ ...specShift, dayOfWeek: 8 })).toThrow(ContractError)
  })

  it('builds the create request', () => {
    expect(shiftToCreateRequest({ assignmentId: 'a-1', day: 1, start: 540, end: 840 })).toEqual({
      assignmentId: 'a-1',
      dayOfWeek: 1,
      startTime: '09:00',
      endTime: '14:00',
    })
  })

  it('builds the update request', () => {
    expect(shiftToUpdateRequest({ day: 2, start: 600, end: 645 })).toEqual({
      dayOfWeek: 2,
      startTime: '10:00',
      endTime: '10:45',
    })
  })

  it('refuses to write a shift that reaches 24:00', () => {
    expect(() => shiftToCreateRequest({ assignmentId: 'a-1', day: 1, start: 1380, end: 1440 })).toThrow(ContractError)
  })
})
