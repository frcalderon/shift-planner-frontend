import { useMutationState, type QueryClient } from '@tanstack/react-query'
import { useMemo } from 'react'
import { queryKeys } from '../../../api/queryKeys'
import type { PlannedEdit } from '../../../domain/editPlan'
import type { IsoWeek } from '../../../domain/isoWeek'

const touchedIdsOf = (variables: unknown) => (variables as PlannedEdit | undefined)?.touchedIds ?? []

/**
 * Ids of the shifts with a request in flight in this week (survivors, absorbed and temporary ids of every pending
 * edit). The grid locks those blocks and `planEdit` rejects edits touching them.
 */
export function usePendingShiftIds(storeId: string, week: IsoWeek): ReadonlySet<string> {
  const ids = useMutationState({
    filters: { mutationKey: queryKeys.shiftEdits(storeId, week.year, week.week), status: 'pending' },
    select: (mutation) => touchedIdsOf(mutation.state.variables),
  })
  // A new array comes back on every change: keep the same set while the ids are the same (ids never contain '|').
  const key = ids.flat().join('|')
  return useMemo(() => new Set(key ? key.split('|') : []), [key])
}

/** The same set, read from the mutation cache right now (not from the last render). */
export function readPendingShiftIds(queryClient: QueryClient, storeId: string, week: IsoWeek): Set<string> {
  const mutations = queryClient.getMutationCache().findAll({
    mutationKey: queryKeys.shiftEdits(storeId, week.year, week.week),
    status: 'pending',
  })
  return new Set(mutations.flatMap((mutation) => touchedIdsOf(mutation.state.variables)))
}
