import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../../api/client'
import { weeklyHoursFromWire, weeklyHoursToWire } from '../../api/mappers'
import { queryKeys } from '../../api/queryKeys'
import type { WeeklyHours } from '../../domain/types'

/** Default weekly hours of a store as domain hours. A store without configuration has 7 closed days. */
export function useDefaultHours(storeId: string) {
  return useQuery({
    queryKey: queryKeys.defaultHours(storeId),
    queryFn: async () =>
      weeklyHoursFromWire(await api.get('/stores/{storeId}/default-hours', { params: { path: { storeId } } })),
    meta: { silent: true },
  })
}

/**
 * Replaces the default hours (PUT, last write wins, no `If-Match`). The screen shows failures itself. Refreshes
 * everything derived from the hours: the effective schedules and the week overviews of this store.
 */
export function useSaveDefaultHours(storeId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (hours: WeeklyHours) =>
      weeklyHoursFromWire(
        await api.put('/stores/{storeId}/default-hours', {
          params: { path: { storeId } },
          body: weeklyHoursToWire(hours),
        }),
      ),
    meta: { silent: true },
    onSuccess: (saved) => {
      queryClient.setQueryData(queryKeys.defaultHours(storeId), saved)
      return Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.defaultHours(storeId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.effectiveSchedules(storeId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.weekOverviews(storeId) }),
      ])
    },
  })
}
