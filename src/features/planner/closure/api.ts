import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '../../../api/client'
import { isApiError } from '../../../api/errors'
import { queryKeys } from '../../../api/queryKeys'
import type { IsoWeek } from '../../../domain/isoWeek'

/**
 * Closes a week (`POST .../close`, ADMIN only, no body). On success the overview is refetched (it now says who closed
 * it) and, when movements were created, every employee query is refreshed: balances (detail and lists) and movement
 * histories all live under `queryKeys.employees`. A 409 (already closed, not ended) or 404 also refetches the
 * overview, so the page shows the real state. The caller shows failures itself.
 */
export function useCloseWeek(storeId: string, week: IsoWeek) {
  const queryClient = useQueryClient()
  const refreshOverview = () =>
    queryClient.invalidateQueries({ queryKey: queryKeys.weekOverview(storeId, week.year, week.week) })
  return useMutation({
    mutationFn: () =>
      api.post('/stores/{storeId}/weeks/{year}/{week}/close', {
        params: { path: { storeId, year: week.year, week: week.week } },
      }),
    meta: { silent: true },
    // Returning the promise keeps the mutation pending until the refreshed overview is in the cache.
    onSuccess: (closure) =>
      Promise.all([
        refreshOverview(),
        closure.movements.length > 0 ? queryClient.invalidateQueries({ queryKey: queryKeys.employees }) : undefined,
      ]),
    onError: (error) => {
      if (isApiError(error) && (error.status === 404 || error.status === 409)) void refreshOverview()
    },
  })
}
