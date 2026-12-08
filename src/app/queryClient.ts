import { MutationCache, QueryCache, QueryClient, type QueryKey } from '@tanstack/react-query'
import { BUG_MESSAGE, errorMessage, STALE_VERSION_MESSAGE } from '../api/errorMessages'
import { isApiError } from '../api/errors'
import type { ToastKind } from '../ui/toast'

declare module '@tanstack/react-query' {
  interface Register {
    queryMeta: {
      /** Skip the global error toast (the screen shows the error itself, e.g. a not-found state). */
      silent?: boolean
    }
    mutationMeta: {
      /** Keys refetched when the mutation fails with 412 (stale version), so the user sees fresh data. */
      invalidates?: readonly QueryKey[]
      /** Skip the global error toast (the form handles the error, e.g. showing a 409 inline). */
      silent?: boolean
    }
  }
}

export type Notify = (notification: { kind: ToastKind; message: string; id?: string }) => void

/** Retry network errors and 5xx at most twice; never retry a 4xx (the same request fails the same way). */
export const MAX_RETRIES = 2

export function shouldRetry(failureCount: number, error: unknown): boolean {
  if (isApiError(error) && error.status < 500) return false
  return failureCount < MAX_RETRIES
}

/**
 * Builds the app QueryClient. Errors of queries and mutations are reported through `notify` (toasts),
 * unless the query or mutation sets `meta.silent`.
 */
export function createQueryClient(notify: Notify): QueryClient {
  const queryCache = new QueryCache({
    onError: (error, query) => {
      if (query.meta?.silent || isSessionRedirect(error)) return
      // One toast per failing message, not one per failing query.
      notify({ kind: 'error', message: errorMessage(error), id: 'query-error' })
    },
  })

  const mutationCache = new MutationCache({
    onError: (error, _variables, _context, mutation) => {
      const meta = mutation.meta
      if (isApiError(error) && error.status === 412) {
        // Business 409s are answered before the version check, so a 412 is purely "stale data".
        for (const queryKey of meta?.invalidates ?? []) void client.invalidateQueries({ queryKey })
        notify({ kind: 'error', message: STALE_VERSION_MESSAGE, id: 'stale-version' })
        return
      }
      if (isApiError(error) && error.status === 428) {
        // A write without If-Match never happens unless the client has a bug.
        console.error('Mutation sent without If-Match (HTTP 428):', error)
        notify({ kind: 'error', message: BUG_MESSAGE, id: 'missing-if-match' })
        return
      }
      if (meta?.silent || isSessionRedirect(error)) return
      notify({ kind: 'error', message: errorMessage(error) })
    },
  })

  // The cache callbacks above use `client`; they only run after it exists.
  const client: QueryClient = new QueryClient({
    queryCache,
    mutationCache,
    defaultOptions: {
      queries: {
        retry: shouldRetry,
        // Fresh for 30 s: returning to the tab refetches only data that is actually stale.
        staleTime: 30_000,
        refetchOnWindowFocus: true,
      },
      mutations: { retry: false },
    },
  })
  return client
}

/** 401 means the login redirect is already under way; a toast would only flash. */
function isSessionRedirect(error: unknown): boolean {
  return isApiError(error) && error.status === 401
}
