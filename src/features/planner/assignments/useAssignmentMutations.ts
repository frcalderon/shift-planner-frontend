import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api, ifMatch } from '../../../api/client'
import { isApiError } from '../../../api/errors'
import { queryKeys } from '../../../api/queryKeys'
import type { AssignmentRequest } from '../../../api/types'
import type { IsoWeek } from '../../../domain/isoWeek'

/**
 * Write hooks for the weekly assignments. Each one refreshes the week overview (the planner's single query):
 * after success, and after the failures that mean "your data is stale" (404, 409, 412). The dialogs show the
 * failure themselves, so there is no global toast, except for 412, which the global handler reports (toast + refetch).
 */
function useWeekRefresh(storeId: string, week: IsoWeek) {
  const queryClient = useQueryClient()
  const key = queryKeys.weekOverview(storeId, week.year, week.week)
  return {
    key,
    refresh: () => queryClient.invalidateQueries({ queryKey: key }),
    refreshOnStale: (error: unknown) => {
      if (isApiError(error) && (error.status === 404 || error.status === 409)) void queryClient.invalidateQueries({ queryKey: key })
    },
  }
}

export function useAssignEmployee(storeId: string, week: IsoWeek) {
  const { key, refresh, refreshOnStale } = useWeekRefresh(storeId, week)
  return useMutation({
    mutationFn: (body: AssignmentRequest) =>
      api.post('/stores/{storeId}/weeks/{year}/{week}/assignments', {
        params: { path: { storeId, year: week.year, week: week.week } },
        body,
      }),
    meta: { silent: true, invalidates: [key] },
    onSuccess: refresh,
    onError: refreshOnStale,
  })
}

export type UpdateAssignmentVariables = { id: string; version: number; contractedHours: number }

/** PUT with `If-Match: <version>`. */
export function useUpdateAssignment(storeId: string, week: IsoWeek) {
  const { key, refresh, refreshOnStale } = useWeekRefresh(storeId, week)
  return useMutation({
    mutationFn: ({ id, version, contractedHours }: UpdateAssignmentVariables) =>
      api.put('/assignments/{id}', { params: { path: { id }, header: ifMatch(version) }, body: { contractedHours } }),
    meta: { silent: true, invalidates: [key] },
    onSuccess: refresh,
    onError: refreshOnStale,
  })
}

export type RemoveAssignmentVariables = { id: string; version: number }

/** DELETE with `If-Match: <version>`; the shifts of the assignment go with it. The global handler reports failures. */
export function useRemoveAssignment(storeId: string, week: IsoWeek) {
  const { key, refresh, refreshOnStale } = useWeekRefresh(storeId, week)
  return useMutation({
    mutationFn: ({ id, version }: RemoveAssignmentVariables) =>
      api.delete('/assignments/{id}', { params: { path: { id }, header: ifMatch(version) } }),
    meta: { invalidates: [key] },
    onSuccess: refresh,
    onError: refreshOnStale,
  })
}
