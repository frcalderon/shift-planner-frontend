import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../../api/client'
import { fetchAllPages } from '../../api/paging'
import { queryKeys } from '../../api/queryKeys'

/** Every manager (unpaginated, sorted by username). The screen shows failures itself, so no global toast. */
export function useManagers() {
  return useQuery({
    queryKey: queryKeys.managers,
    queryFn: () => api.get('/managers'),
    meta: { silent: true },
  })
}

/** The stores assigned to one manager. `managerId` is the Keycloak `sub`: encoded by the client in the path. */
export function useManagerStores(managerId: string) {
  return useQuery({
    queryKey: queryKeys.managerStores(managerId),
    queryFn: () => api.get('/managers/{managerId}/stores', { params: { path: { managerId } } }),
    meta: { silent: true },
  })
}

/** Every store, for the multi-select and for the names in the list (an ADMIN gets all of them). */
export function useAssignableStores() {
  return useQuery({
    queryKey: queryKeys.storesAll,
    queryFn: () => fetchAllPages((query) => api.get('/stores', { params: { query } })),
    meta: { silent: true },
  })
}

/** PUT replaces the whole set (idempotent, no `If-Match`). The dialog shows failures itself. */
export function useReplaceManagerStores() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ managerId, storeIds }: { managerId: string; storeIds: string[] }) =>
      api.put('/managers/{managerId}/stores', { params: { path: { managerId } }, body: { storeIds } }),
    meta: { silent: true },
    onSuccess: (_data, { managerId }) => queryClient.invalidateQueries({ queryKey: queryKeys.managerStores(managerId) }),
  })
}
