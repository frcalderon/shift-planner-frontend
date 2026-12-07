import { describe, expect, it } from 'vitest'
import { currentIsoWeek } from './isoWeek'

describe('currentIsoWeek', () => {
  it.each([
    [new Date(2021, 0, 3), 2020, 53],
    [new Date(2021, 0, 4), 2021, 1],
    [new Date(2024, 11, 30), 2025, 1],
    [new Date(2026, 11, 7), 2026, 50],
  ])('%s -> %i-W%i', (date, year, week) => {
    expect(currentIsoWeek(date)).toEqual({ year, week })
  })
})
