import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '../../../api/client'
import { isApiError } from '../../../api/errors'
import { queryKeys } from '../../../api/queryKeys'
import type { IsoWeek } from '../../../domain/isoWeek'

/**
 * Publishes a week (`POST .../publish`, no body). On success the overview is refetched (publication badge, change
 * marks, removed employees). A 409 (closed, ended) or 404 also refetches it so the page shows the real state.
 * The caller shows failures itself.
 */
export function usePublishWeek(storeId: string, week: IsoWeek) {
  const queryClient = useQueryClient()
  const refreshOverview = () =>
    queryClient.invalidateQueries({ queryKey: queryKeys.weekOverview(storeId, week.year, week.week) })
  return useMutation({
    mutationFn: () =>
      api.post('/stores/{storeId}/weeks/{year}/{week}/publish', {
        params: { path: { storeId, year: week.year, week: week.week } },
      }),
    meta: { silent: true },
    onSuccess: () => refreshOverview(),
    onError: (error) => {
      if (isApiError(error) && (error.status === 404 || error.status === 409)) void refreshOverview()
    },
  })
}
