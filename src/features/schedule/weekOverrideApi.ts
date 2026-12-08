import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '../../api/client'
import { weeklyHoursToWire } from '../../api/mappers'
import { isApiError } from '../../api/errors'
import { queryKeys } from '../../api/queryKeys'
import type { IsoWeek } from '../../domain/isoWeek'
import type { WeeklyHours } from '../../domain/types'

/**
 * Refreshes what depends on the hours of one week: its effective schedule and its overview (the planner query).
 * Also after the failures that mean "your data is stale" (404, 409).
 */
function useRefreshWeek(storeId: string, week: IsoWeek) {
  const queryClient = useQueryClient()
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.effectiveSchedule(storeId, week.year, week.week) }),
      queryClient.invalidateQueries({ queryKey: queryKeys.weekOverview(storeId, week.year, week.week) }),
    ])
  const refreshOnStale = (error: unknown) => {
    if (isApiError(error) && (error.status === 404 || error.status === 409)) void refresh()
  }
  return { refresh, refreshOnStale }
}

const path = (storeId: string, week: IsoWeek) => ({ storeId, year: week.year, week: week.week })

/** Creates or replaces the override of a week (PUT, last write wins, no `If-Match`). The screen shows failures. */
export function useSaveWeekOverride(storeId: string, week: IsoWeek) {
  const { refresh, refreshOnStale } = useRefreshWeek(storeId, week)
  return useMutation({
    mutationFn: (hours: WeeklyHours) =>
      api.put('/stores/{storeId}/schedules/{year}/{week}', {
        params: { path: path(storeId, week) },
        body: weeklyHoursToWire(hours),
      }),
    meta: { silent: true },
    // Returning the promise keeps the mutation pending until the refreshed overview is in the cache.
    onSuccess: refresh,
    onError: refreshOnStale,
  })
}

/** Deletes the override of a week so the default hours apply again. The screen shows failures. */
export function useRevertWeekOverride(storeId: string, week: IsoWeek) {
  const { refresh, refreshOnStale } = useRefreshWeek(storeId, week)
  return useMutation({
    mutationFn: () => api.delete('/stores/{storeId}/schedules/{year}/{week}', { params: { path: path(storeId, week) } }),
    meta: { silent: true },
    onSuccess: refresh,
    onError: refreshOnStale,
  })
}
