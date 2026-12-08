import { hasCode } from '../../api/errors'
import { compareIsoWeeks, isoWeeksEqual, type IsoWeek } from '../../domain/isoWeek'
import type { Shift } from '../../domain/types'

/**
 * The distinct shift ids of a 409 SCHEDULE_CONFLICTS_WITH_SHIFTS (the hours change was rejected because those shifts
 * would fall outside them), or `null` when the error is anything else or names no shift (the caller then shows the
 * generic message).
 */
export function conflictShiftIds(error: unknown): string[] | null {
  if (!hasCode(error, 'SCHEDULE_CONFLICTS_WITH_SHIFTS')) return null
  const ids = error.extras.shiftIds
  if (!Array.isArray(ids)) return null
  const distinct = [...new Set(ids.filter((id): id is string => typeof id === 'string'))]
  return distinct.length > 0 ? distinct : null
}

/** First 8 characters of an id, enough to tell shifts apart in a list. */
export const shortId = (id: string) => id.slice(0, 8)

/** One conflicting shift. `shift` is null when `GET /shifts/{id}` failed; `week` and `employeeName` only when derivable. */
export type ConflictEntry = { id: string; shift: Shift | null; week?: IsoWeek; employeeName?: string }

export type ConflictGroup = { week: IsoWeek | null; entries: ConflictEntry[] }

/**
 * Groups by week (entries without a week last) and sorts each group by day and start; shifts whose details are
 * unavailable go to the end of their group, in id order. The input is not modified.
 */
export function groupConflicts(entries: readonly ConflictEntry[]): ConflictGroup[] {
  const groups: ConflictGroup[] = []
  for (const entry of entries) {
    const week = entry.week ?? null
    let group = groups.find((candidate) =>
      candidate.week === null || week === null ? candidate.week === week : isoWeeksEqual(candidate.week, week),
    )
    if (!group) {
      group = { week, entries: [] }
      groups.push(group)
    }
    group.entries.push(entry)
  }
  const byDetails = (a: ConflictEntry, b: ConflictEntry) => {
    if (a.shift && b.shift) return a.shift.day - b.shift.day || a.shift.start - b.shift.start || a.id.localeCompare(b.id)
    if (a.shift || b.shift) return a.shift ? -1 : 1
    return a.id.localeCompare(b.id)
  }
  for (const group of groups) group.entries.sort(byDetails)
  return groups.sort((a, b) => (a.week && b.week ? compareIsoWeeks(a.week, b.week) : a.week ? -1 : b.week ? 1 : 0))
}
