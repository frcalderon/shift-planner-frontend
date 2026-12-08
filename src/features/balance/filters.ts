import type { BalanceMovementType } from '../../api/types'
import type { MovementsQuery } from './api'

export const MOVEMENT_TYPES: readonly BalanceMovementType[] = ['MANUAL_ADJUSTMENT', 'WEEK_CLOSURE']

export const MOVEMENT_TYPE_LABELS: Record<BalanceMovementType, string> = {
  MANUAL_ADJUSTMENT: 'Manual adjustment',
  WEEK_CLOSURE: 'Week closure',
}

/** True for a real calendar date written `yyyy-MM-dd`. */
export function isIsoDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return false
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])]
  const date = new Date(Date.UTC(year, month - 1, day))
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
}

/**
 * Reads the movement filters from the URL query string: `type`, `from`, `to` and `page` (1-based).
 * Unknown or malformed values are ignored. Returns the 0-based page, as the API.
 */
export function parseMovementFilters(params: URLSearchParams): MovementsQuery {
  const type = params.get('type')
  const from = params.get('from')
  const to = params.get('to')
  const page = Number(params.get('page'))
  return {
    page: Number.isInteger(page) && page >= 1 ? page - 1 : 0,
    type: MOVEMENT_TYPES.find((candidate) => candidate === type),
    from: from && isIsoDate(from) ? from : undefined,
    to: to && isIsoDate(to) ? to : undefined,
  }
}

/** Inverse of `parseMovementFilters`: only the set filters, page 1-based and omitted for the first page. */
export function movementFiltersToParams({ page, type, from, to }: MovementsQuery): URLSearchParams {
  const params = new URLSearchParams()
  if (type) params.set('type', type)
  if (from) params.set('from', from)
  if (to) params.set('to', to)
  if (page > 0) params.set('page', String(page + 1))
  return params
}

/** Error message when `from` is after `to` (both `yyyy-MM-dd`, compared as text), else `undefined`. */
export function dateRangeError({ from, to }: Pick<MovementsQuery, 'from' | 'to'>): string | undefined {
  return from && to && from > to ? '"From" must be on or before "To".' : undefined
}

const madridFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Madrid',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

/** "2026-10-22T09:15:30Z" -> "22/10/2026, 11:15" (Europe/Madrid, whatever the browser zone). */
export function formatMovementDate(iso: string): string {
  const date = new Date(iso)
  // Never let a malformed server value crash the table: show it as is.
  return Number.isNaN(date.getTime()) ? iso : madridFormat.format(date)
}
