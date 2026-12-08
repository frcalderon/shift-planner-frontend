import { describe, expect, it } from 'vitest'
import {
  formatDuration,
  formatHours,
  formatHoursInput,
  formatSignedHours,
  hasAtMostTwoDecimals,
  hoursToMinutes,
  minutesToHours,
  parseHoursInput,
  roundHours,
} from './hours'

describe('parseHoursInput / formatHoursInput', () => {
  it.each([
    ['37', 37],
    ['37.5', 37.5],
    [' 37,25 ', 37.25],
    ['.5', 0.5],
    ['0', 0],
    ['37.123', 37.123],
  ])('parses %j as %d', (text, expected) => {
    expect(parseHoursInput(text)).toBe(expected)
  })

  it.each(['', ' ', 'abc', '-1', '+1', '1e3', '1.2.3', '1,2,3', '.', '1 2'])('rejects %j', (text) => {
    expect(parseHoursInput(text)).toBeNull()
  })

  it('formats with 2 decimals', () => {
    expect(formatHoursInput(37.5)).toBe('37.50')
    expect(formatHoursInput(40)).toBe('40.00')
  })
})

describe('roundHours', () => {
  it('rounds to 2 decimals', () => {
    expect(roundHours(0.1 + 0.2)).toBe(0.3)
    expect(roundHours(1.005)).toBe(1.01)
    expect(roundHours(1 / 3)).toBe(0.33)
    expect(roundHours(37.5)).toBe(37.5)
  })

  it('is symmetric for negatives and never returns -0', () => {
    expect(roundHours(-1.005)).toBe(-1.01)
    expect(roundHours(-1 / 3)).toBe(-0.33)
    expect(Object.is(roundHours(-0), 0)).toBe(true)
    expect(Object.is(roundHours(-0.001), 0)).toBe(true)
  })
})

describe('minutes and hours', () => {
  it('converts exactly on the 15-minute grid', () => {
    expect(minutesToHours(1530)).toBe(25.5)
    expect(minutesToHours(15)).toBe(0.25)
    expect(hoursToMinutes(25.5)).toBe(1530)
    expect(hoursToMinutes(37.33)).toBe(2240)
  })
})

describe('hasAtMostTwoDecimals', () => {
  it('detects more than 2 decimals', () => {
    expect(hasAtMostTwoDecimals(37.333)).toBe(false)
    expect(hasAtMostTwoDecimals(1.005)).toBe(false)
    expect(hasAtMostTwoDecimals(37.33)).toBe(true)
    expect(hasAtMostTwoDecimals(40)).toBe(true)
    expect(hasAtMostTwoDecimals(0.1 + 0.2)).toBe(true)
    expect(hasAtMostTwoDecimals(Infinity)).toBe(false)
  })
})

describe('formatting', () => {
  it('formatHours uses 2 decimals', () => {
    expect(formatHours(38.5)).toBe('38.50 h')
    expect(formatHours(40)).toBe('40.00 h')
    expect(formatHours(-0)).toBe('0.00 h')
    expect(formatHours(-0.001)).toBe('0.00 h')
  })

  it('formatSignedHours shows the sign explicitly', () => {
    expect(formatSignedHours(1.5)).toBe('+1.50 h')
    expect(formatSignedHours(-1.5)).toBe('\u22121.50 h')
    expect(formatSignedHours(0)).toBe('0.00 h')
    expect(formatSignedHours(-0)).toBe('0.00 h')
  })

  it('formatDuration formats minutes as hours', () => {
    expect(formatDuration(270)).toBe('4.50 h')
    expect(formatDuration(60)).toBe('1.00 h')
    expect(formatDuration(0)).toBe('0.00 h')
  })
})
