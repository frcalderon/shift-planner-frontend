import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, ifMatch } from '../../api/client'
import { queryKeys } from '../../api/queryKeys'
import type { Store, StoreRequest } from '../../api/types'

export const STORES_PAGE_SIZE = 20

/** One page of stores (0-based `page`), sorted by name by the server. Keeps the previous page while the next loads. */
export function useStores(page: number, size = STORES_PAGE_SIZE) {
  return useQuery({
    queryKey: queryKeys.storesPage(page, size),
    queryFn: () => api.get('/stores', { params: { query: { page, size } } }),
    placeholderData: keepPreviousData,
  })
}

/** One store. The screen shows 404 itself, so no global error toast. */
export function useStore(storeId: string) {
  return useQuery({
    queryKey: queryKeys.store(storeId),
    queryFn: () => api.get('/stores/{id}', { params: { path: { id: storeId } } }),
    meta: { silent: true },
  })
}

/** Forms show the failure themselves (field errors, banner), so no global toast. */
export function useCreateStore() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (body: StoreRequest) => api.post('/stores', { body }),
    meta: { silent: true },
    onSuccess: (store) => {
      queryClient.setQueryData(queryKeys.store(store.id), store)
      return queryClient.invalidateQueries({ queryKey: queryKeys.stores })
    },
  })
}

export type UpdateStoreVariables = { id: string; version: number; body: StoreRequest }

/** PUT with `If-Match`. A 412 refetches the store (global handler, `meta.invalidates`) and toasts. */
export function useUpdateStore() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, version, body }: UpdateStoreVariables) =>
      api.put('/stores/{id}', { params: { path: { id }, header: ifMatch(version) }, body }),
    meta: { silent: true, invalidates: [queryKeys.stores] },
    onSuccess: (store: Store) => {
      queryClient.setQueryData(queryKeys.store(store.id), store)
      return queryClient.invalidateQueries({ queryKey: queryKeys.stores })
    },
  })
}

export type DeleteStoreVariables = { id: string; version: number }

/** DELETE with `If-Match`. The screen explains 409s itself; a 412 refetches and toasts globally. */
export function useDeleteStore() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, version }: DeleteStoreVariables) =>
      api.delete('/stores/{id}', { params: { path: { id }, header: ifMatch(version) } }),
    meta: { silent: true, invalidates: [queryKeys.stores] },
    onSuccess: (_data, { id }) => {
      // The detail page is still mounted until it navigates away: refetching or removing the deleted store now
      // would flash a not-found or loading state. Refresh the rest, and drop the entry once the page has left.
      setTimeout(() => queryClient.removeQueries({ queryKey: queryKeys.store(id) }), 0)
      return queryClient.invalidateQueries({ queryKey: queryKeys.stores, predicate: (query) => query.queryKey[1] !== id })
    },
  })
}
