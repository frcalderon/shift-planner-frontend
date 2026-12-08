import { useQuery } from '@tanstack/react-query'
import { api } from '../../api/client'
import { fetchAllPages } from '../../api/paging'
import { weekPlanFromWire } from '../../api/mappers'
import { queryKeys } from '../../api/queryKeys'
import type { IsoWeek } from '../../domain/isoWeek'

/**
 * The week overview of a store: the single query behind the planner page, cached as domain data.
 * No `keepPreviousData`: while another week loads the page shows a skeleton, never the previous
 * week's shifts under a new URL. The page shows every error itself, so no global toast.
 */
export function useWeekPlan(storeId: string, week: IsoWeek) {
  return useQuery({
    queryKey: queryKeys.weekOverview(storeId, week.year, week.week),
    queryFn: async () =>
      weekPlanFromWire(
        await api.get('/stores/{storeId}/weeks/{year}/{week}', {
          params: { path: { storeId, year: week.year, week: week.week } },
        }),
      ),
    meta: { silent: true },
  })
}

/** Every store, for the store selector. Failures leave the selector with only the current store. */
export function useAllStores() {
  return useQuery({
    queryKey: queryKeys.storesAll,
    queryFn: () => fetchAllPages((query) => api.get('/stores', { params: { query } })),
    meta: { silent: true },
  })
}
