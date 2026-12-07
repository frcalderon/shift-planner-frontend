import { describe, expect, it } from 'vitest'
import { GRID_MINUTES, MAX_TIME, MINUTES_PER_DAY, formatTime, generateCells, parseTime } from './time'

describe('parseTime', () => {
  it.each([
    ['00:00', 0],
    ['09:05', 545],
    ['09:30', 570],
    ['23:45', 1425],
    ['23:59', 1439],
  ])('accepts %s', (input, expected) => {
    expect(parseTime(input)).toBe(expected)
  })

  it.each(['9:00', '24:00', '12:60', '09:00:00', '', ' 09:00', '09:00 ', '9:5', 'ab:cd', '-1:00'])(
    'rejects %j',
    (input) => {
      expect(parseTime(input)).toBeNull()
    },
  )
})

describe('formatTime', () => {
  it('pads hours and minutes', () => {
    expect(formatTime(0)).toBe('00:00')
    expect(formatTime(545)).toBe('09:05')
    expect(formatTime(570)).toBe('09:30')
    expect(formatTime(1425)).toBe('23:45')
  })

  it('round-trips with parseTime', () => {
    expect(formatTime(parseTime('14:15')!)).toBe('14:15')
  })
})

describe('constants', () => {
  it('describes the 15-minute grid and the 23:45 limit', () => {
    expect(GRID_MINUTES).toBe(15)
    expect(MAX_TIME).toBe(parseTime('23:45'))
    expect(MINUTES_PER_DAY).toBe(24 * 60)
  })
})

describe('generateCells', () => {
  it('generates one cell per step between opens and closes', () => {
    expect(generateCells(570, 600, 15)).toEqual([570, 585])
  })

  it('returns an empty list if opens === closes', () => {
    expect(generateCells(600, 600, 15)).toEqual([])
  })
})
