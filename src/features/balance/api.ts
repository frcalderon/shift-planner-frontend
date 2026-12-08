import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../../api/client'
import { queryKeys } from '../../api/queryKeys'
import type { BalanceMovementType, CreateBalanceAdjustmentRequest } from '../../api/types'

export const MOVEMENTS_PAGE_SIZE = 20

export type MovementsQuery = {
  /** 0-based page. */
  page: number
  type?: BalanceMovementType
  /** `yyyy-MM-dd`, inclusive. */
  from?: string
  /** `yyyy-MM-dd`, inclusive. */
  to?: string
}

/**
 * One page of the employee's balance movements, newest first. The screen shows failures itself (a 400 for a
 * bad range included), so no global toast. `enabled: false` pauses the query (e.g. while `from > to`).
 */
export function useBalanceMovements(
  employeeId: string,
  { page, type, from, to }: MovementsQuery,
  options: { enabled?: boolean } = {},
) {
  const size = MOVEMENTS_PAGE_SIZE
  return useQuery({
    queryKey: queryKeys.balanceMovements(employeeId, { page, size, type, from, to }),
    queryFn: () =>
      api.get('/employees/{employeeId}/balance/movements', {
        params: { path: { employeeId }, query: { page, size, type, from, to } },
      }),
    placeholderData: keepPreviousData,
    enabled: options.enabled ?? true,
    meta: { silent: true },
  })
}

/**
 * POST an adjustment. The balance in the cache comes from the response (the employee's version does not change),
 * then the movements and the other employee queries (list pages) are refetched. The form shows failures itself.
 */
export function useCreateAdjustment(employeeId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (body: CreateBalanceAdjustmentRequest) =>
      api.post('/employees/{employeeId}/balance/adjustments', { params: { path: { employeeId } }, body }),
    meta: { silent: true },
    onSuccess: ({ currentBalance }) => {
      queryClient.setQueryData(queryKeys.employee(employeeId), (employee: unknown) =>
        employee && typeof employee === 'object' ? { ...employee, currentBalance } : employee,
      )
      // Everything under `employees` except the detail entry just updated.
      return queryClient.invalidateQueries({
        queryKey: queryKeys.employees,
        predicate: (query) => query.queryKey.length !== 2 || query.queryKey[1] !== employeeId,
      })
    },
  })
}
