import { useQuery } from '@tanstack/react-query'
import { api } from '../../api/client'
import { shiftFromWire } from '../../api/mappers'
import { queryKeys } from '../../api/queryKeys'
import type { Shift } from '../../domain/types'

const MAX_PARALLEL_LOOKUPS = 5

/**
 * Reads each shift with `GET /shifts/{id}`, at most `limit` requests at a time. A lookup that fails (404 because the
 * shift was deleted meanwhile, network, 5xx) yields `null` for that id instead of failing the whole list.
 */
export async function resolveShifts(
  ids: readonly string[],
  limit = MAX_PARALLEL_LOOKUPS,
): Promise<{ id: string; shift: Shift | null }[]> {
  const distinct = [...new Set(ids)]
  const results: { id: string; shift: Shift | null }[] = distinct.map((id) => ({ id, shift: null }))
  let next = 0
  const worker = async () => {
    while (next < distinct.length) {
      const index = next++
      try {
        results[index].shift = shiftFromWire(await api.get('/shifts/{id}', { params: { path: { id: distinct[index] } } }))
      } catch {
        // Left as null: the dialog says the details are unavailable.
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, distinct.length) }, worker))
  return results
}

/** The conflicting shifts of a rejected hours change, resolved once per dialog (no caching afterwards). */
export function useConflictShifts(shiftIds: readonly string[]) {
  return useQuery({
    queryKey: queryKeys.conflictShifts(shiftIds),
    queryFn: () => resolveShifts(shiftIds),
    gcTime: 0,
    staleTime: Infinity,
    meta: { silent: true },
  })
}
