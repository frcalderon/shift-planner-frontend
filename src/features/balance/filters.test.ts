import { describe, expect, it } from 'vitest'
import { dateRangeError, formatMovementDate, isIsoDate, movementFiltersToParams, parseMovementFilters } from './filters'

const parse = (search: string) => parseMovementFilters(new URLSearchParams(search))

describe('parseMovementFilters', () => {
  it('defaults to the first page with no filters', () => {
    expect(parse('')).toEqual({ page: 0, type: undefined, from: undefined, to: undefined })
  })

  it('reads type, dates and the 1-based page', () => {
    expect(parse('type=WEEK_CLOSURE&from=2026-10-01&to=2026-10-31&page=3')).toEqual({
      page: 2,
      type: 'WEEK_CLOSURE',
      from: '2026-10-01',
      to: '2026-10-31',
    })
  })

  it('ignores malformed values', () => {
    expect(parse('type=OTHER&from=2026-02-30&to=yesterday&page=0')).toEqual({
      page: 0,
      type: undefined,
      from: undefined,
      to: undefined,
    })
    expect(parse('page=abc').page).toBe(0)
    expect(parse('page=1.5').page).toBe(0)
  })
})

describe('movementFiltersToParams', () => {
  it('writes only the set filters and omits the first page', () => {
    expect(movementFiltersToParams({ page: 0 }).toString()).toBe('')
    expect(movementFiltersToParams({ page: 1, type: 'MANUAL_ADJUSTMENT', from: '2026-10-01' }).toString()).toBe(
      'type=MANUAL_ADJUSTMENT&from=2026-10-01&page=2',
    )
  })

  it('round trips', () => {
    const query = { page: 4, type: 'WEEK_CLOSURE' as const, from: '2026-01-01', to: '2026-12-31' }
    expect(parseMovementFilters(movementFiltersToParams(query))).toEqual(query)
  })
})

describe('dateRangeError', () => {
  it('flags from after to only', () => {
    expect(dateRangeError({ from: '2026-10-02', to: '2026-10-01' })).toBeDefined()
    expect(dateRangeError({ from: '2026-10-01', to: '2026-10-01' })).toBeUndefined()
    expect(dateRangeError({ from: '2026-10-01' })).toBeUndefined()
    expect(dateRangeError({})).toBeUndefined()
  })
})

describe('isIsoDate', () => {
  it('accepts real dates only', () => {
    expect(isIsoDate('2024-02-29')).toBe(true)
    expect(isIsoDate('2026-02-29')).toBe(false)
    expect(isIsoDate('2026-1-1')).toBe(false)
  })
})

describe('formatMovementDate', () => {
  it('shows Europe/Madrid time (summer and winter)', () => {
    expect(formatMovementDate('2026-10-22T09:15:30Z')).toBe('22/10/2026, 11:15')
    expect(formatMovementDate('2026-01-15T09:15:30Z')).toBe('15/01/2026, 10:15')
  })
})

describe('formatMovementDate with malformed input', () => {
  it('returns the raw value instead of throwing', () => {
    expect(formatMovementDate('not-a-date')).toBe('not-a-date')
  })
})
