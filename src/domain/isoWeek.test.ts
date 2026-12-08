import { describe, expect, it } from 'vitest'
import {
  compareIsoWeeks,
  currentIsoWeek,
  dateOf,
  formatIsoWeek,
  formatWeekLabel,
  isValidIsoWeek,
  isoDayOfWeek,
  isoWeekOf,
  isoWeeksEqual,
  mondayOf,
  nextIsoWeek,
  parseIsoWeek,
  prevIsoWeek,
  sundayOf,
  toIsoDate,
  weeksInYear,
} from './isoWeek'

const d = (year: number, month: number, day: number) => ({ year, month, day })
const w = (year: number, week: number) => ({ year, week })

describe('isoDayOfWeek', () => {
  it('maps Monday to 1 and Sunday to 7', () => {
    expect(isoDayOfWeek(d(2026, 12, 7))).toBe(1)
    expect(isoDayOfWeek(d(2026, 12, 13))).toBe(7)
    expect(isoDayOfWeek(d(2026, 12, 10))).toBe(4)
  })
})

describe('isoWeekOf', () => {
  it('finds the current week and its Monday/Sunday', () => {
    expect(isoWeekOf(d(2026, 12, 7))).toEqual(w(2026, 50))
    expect(isoWeekOf(d(2026, 12, 13))).toEqual(w(2026, 50))
    expect(mondayOf(w(2026, 50))).toEqual(d(2026, 12, 7))
    expect(sundayOf(w(2026, 50))).toEqual(d(2026, 12, 13))
  })

  it.each([
    [d(2024, 12, 30), w(2025, 1)],
    [d(2025, 12, 29), w(2026, 1)],
    [d(2019, 12, 30), w(2020, 1)],
    [d(2008, 12, 29), w(2009, 1)],
  ])('assigns December date %j (week 1 starts in December) to %j', (date, expected) => {
    expect(isoWeekOf(date)).toEqual(expected)
  })

  it('puts the Monday of 2025-W01 in December 2024', () => {
    expect(mondayOf(w(2025, 1))).toEqual(d(2024, 12, 30))
  })

  it('assigns early January dates to the previous ISO year', () => {
    expect(isoWeekOf(d(2021, 1, 1))).toEqual(w(2020, 53))
    expect(isoWeekOf(d(2021, 1, 3))).toEqual(w(2020, 53))
    expect(isoWeekOf(d(2022, 1, 1))).toEqual(w(2021, 52))
  })

  it('handles week 53 of 2026', () => {
    expect(isoWeekOf(d(2026, 12, 28))).toEqual(w(2026, 53))
    expect(isoWeekOf(d(2027, 1, 3))).toEqual(w(2026, 53))
    expect(isoWeekOf(d(2027, 1, 4))).toEqual(w(2027, 1))
    expect(mondayOf(w(2026, 53))).toEqual(d(2026, 12, 28))
  })
})

describe('weeksInYear', () => {
  it.each([2004, 2009, 2015, 2020, 2026, 2032, 1992])('is 53 for %i', (year) => {
    expect(weeksInYear(year)).toBe(53)
  })
  it.each([2024, 2025, 2027])('is 52 for %i', (year) => {
    expect(weeksInYear(year)).toBe(52)
  })
})

describe('isValidIsoWeek', () => {
  it('accepts week 53 only in long years', () => {
    expect(isValidIsoWeek(2026, 53)).toBe(true)
    expect(isValidIsoWeek(2025, 53)).toBe(false)
  })
  it('rejects out-of-range and non-integer values', () => {
    expect(isValidIsoWeek(2026, 0)).toBe(false)
    expect(isValidIsoWeek(2026, 54)).toBe(false)
    expect(isValidIsoWeek(2026.5, 10)).toBe(false)
    expect(isValidIsoWeek(2026, 1.5)).toBe(false)
    expect(isValidIsoWeek(0, 1)).toBe(false)
    expect(isValidIsoWeek(10000, 1)).toBe(false)
  })
})

describe('nextIsoWeek / prevIsoWeek', () => {
  it('crosses year boundaries', () => {
    expect(nextIsoWeek(w(2026, 53))).toEqual(w(2027, 1))
    expect(nextIsoWeek(w(2025, 52))).toEqual(w(2026, 1))
    expect(nextIsoWeek(w(2026, 10))).toEqual(w(2026, 11))
    expect(prevIsoWeek(w(2027, 1))).toEqual(w(2026, 53))
    expect(prevIsoWeek(w(2026, 1))).toEqual(w(2025, 52))
    expect(prevIsoWeek(w(2026, 10))).toEqual(w(2026, 9))
  })
  it('returns null outside 1..9999', () => {
    expect(prevIsoWeek(w(1, 1))).toBeNull()
    expect(nextIsoWeek(w(9999, 52))).toBeNull()
  })
})

describe('year 1 and 9999', () => {
  it('does not fall into the Date.UTC two-digit-year trap', () => {
    expect(mondayOf(w(1, 1))).toEqual(d(1, 1, 1))
    expect(toIsoDate(mondayOf(w(1, 1)))).toBe('0001-01-01')
  })
  it('handles year 9999', () => {
    expect(isValidIsoWeek(9999, 52)).toBe(true)
    expect(isoWeekOf(sundayOf(w(9999, 52)))).toEqual(w(9999, 52))
  })
})

describe('round trip', () => {
  it('isoWeekOf(mondayOf(w)) and isoWeekOf(sundayOf(w)) return w for 2015-2032', () => {
    for (let year = 2015; year <= 2032; year++) {
      for (let week = 1; week <= weeksInYear(year); week++) {
        expect(isoWeekOf(mondayOf(w(year, week)))).toEqual(w(year, week))
        expect(isoWeekOf(sundayOf(w(year, week)))).toEqual(w(year, week))
      }
    }
  })
})

describe('dateOf', () => {
  it('returns the date of a day within the week', () => {
    expect(dateOf(w(2026, 50), 1)).toEqual(d(2026, 12, 7))
    expect(dateOf(w(2026, 50), 7)).toEqual(d(2026, 12, 13))
    expect(dateOf(w(2026, 53), 5)).toEqual(d(2027, 1, 1))
  })
})

describe('currentIsoWeek', () => {
  it('uses the local calendar date', () => {
    expect(currentIsoWeek(new Date(2026, 11, 31, 23, 30))).toEqual(w(2026, 53))
    expect(currentIsoWeek(new Date(2026, 11, 7, 0, 5))).toEqual(w(2026, 50))
  })
  it('defaults to now', () => {
    const now = currentIsoWeek()
    expect(isValidIsoWeek(now.year, now.week)).toBe(true)
  })
})

describe('parseIsoWeek', () => {
  it('parses valid params', () => {
    expect(parseIsoWeek('2026', '50')).toEqual(w(2026, 50))
    expect(parseIsoWeek('2026', '53')).toEqual(w(2026, 53))
  })
  it.each([
    ['2026', '053'],
    ['20x6', '50'],
    ['', ''],
    ['2025', '53'],
    ['2026', ''],
    ['2026', '0'],
    ['10000', '1'],
  ])('rejects %j/%j', (year, week) => {
    expect(parseIsoWeek(year, week)).toBeNull()
  })
})

describe('compare, equality and formatting', () => {
  it('compares weeks', () => {
    expect(compareIsoWeeks(w(2026, 1), w(2026, 2))).toBeLessThan(0)
    expect(compareIsoWeeks(w(2027, 1), w(2026, 53))).toBeGreaterThan(0)
    expect(compareIsoWeeks(w(2026, 5), w(2026, 5))).toBe(0)
    expect(isoWeeksEqual(w(2026, 5), w(2026, 5))).toBe(true)
    expect(isoWeeksEqual(w(2026, 5), w(2025, 5))).toBe(false)
  })
  it('formats weeks and dates zero-padded', () => {
    expect(formatIsoWeek(w(2026, 50))).toBe('2026-W50')
    expect(formatIsoWeek(w(2026, 5))).toBe('2026-W05')
    expect(toIsoDate(d(2026, 12, 7))).toBe('2026-12-07')
    expect(toIsoDate(d(1, 1, 1))).toBe('0001-01-01')
  })
})

describe('formatWeekLabel', () => {
  it('formats a week inside one month', () => {
    expect(formatWeekLabel(w(2026, 50))).toBe('2026-W50 · 7–13 Dec 2026')
  })

  it('shows both months when the week crosses a month', () => {
    expect(formatWeekLabel(w(2026, 44))).toBe('2026-W44 · 26 Oct–1 Nov 2026')
  })

  it('shows both years when the week crosses a year', () => {
    expect(formatWeekLabel(w(2026, 53))).toBe('2026-W53 · 28 Dec 2026–3 Jan 2027')
    expect(formatWeekLabel(w(2025, 1))).toBe('2025-W01 · 30 Dec 2024–5 Jan 2025')
  })
})
