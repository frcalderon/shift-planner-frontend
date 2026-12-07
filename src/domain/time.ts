// All times are handled as minutes since midnight (integers). `parseTime` and
// `formatTime` are the only "HH:mm" converters: they are used when rendering,
// for <input type="time"> values and at the API boundary (src/api/mappers.ts).
// No other domain function accepts or returns "HH:mm".
import type { Minutes } from './types'

export const MINUTES_PER_DAY = 1440
/** The scheduling grid: all shift and opening times are multiples of this. */
export const GRID_MINUTES = 15
/** Latest allowed time (23:45): neither shifts nor closing times may reach 24:00. */
export const MAX_TIME = 1425

const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/

/** "09:30" -> 570. Strict: returns `null` unless the input is exactly "HH:mm" (00:00–23:59). */
export function parseTime(time: string): Minutes | null {
  const match = TIME_PATTERN.exec(time)
  if (!match) return null
  return Number(match[1]) * 60 + Number(match[2])
}

/** 570 -> "09:30" */
export function formatTime(minutes: Minutes): string {
  const hours = Math.floor(minutes / 60)
  const remainder = minutes % 60
  return `${String(hours).padStart(2, '0')}:${String(remainder).padStart(2, '0')}`
}

/**
 * Returns the start minute of each cell of size `step` between `opens`
 * (inclusive) and `closes` (exclusive). For example generateCells(570, 600, 15)
 * -> [570, 585].
 */
export function generateCells(opens: number, closes: number, step: number): number[] {
  const cells: number[] = []
  for (let minute = opens; minute < closes; minute += step) {
    cells.push(minute)
  }
  return cells
}
