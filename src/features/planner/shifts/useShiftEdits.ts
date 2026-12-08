import { useMutation, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { useCallback } from 'react'
import { isApiError } from '../../../api/errors'
import { queryKeys } from '../../../api/queryKeys'
import type { EditIntent } from '../../../components/gridTypes'
import { applyOps, planEdit, type EditPlanResult, type PlannedEdit } from '../../../domain/editPlan'
import type { IsoWeek } from '../../../domain/isoWeek'
import type { Shift } from '../../../domain/types'
import type { WeekPlan } from '../../../domain/weekPlan'
import { useToast } from '../../../ui/toast'
import { runShiftOps } from './runShiftOps'
import { describeShiftError } from './shiftErrors'
import { readPendingShiftIds, usePendingShiftIds } from './usePendingShiftIds'

type Context = { snapshot?: WeekPlan }

/**
 * Persists grid edits of one week through the shifts API, writing straight into the week overview cache.
 *
 * `edit(intent)` plans the intent against the cached plan (`planEdit`, with the shifts in flight locked) and, when
 * there is something to send, runs it:
 *   1. optimistic: in-flight overview fetches are cancelled and the cache shows the edited shifts at once;
 *   2. the ops run sequentially in `planEdit` order (DELETE absorbed shifts first, then PUT/POST the survivor);
 *      each PUT/POST response replaces its shift in the cache (new version, real id instead of `tmp-…`);
 *   3. on any failure the shifts of this edit go back to how they were and a message is shown. A partial failure
 *      (DELETEs done, PUT refused) cannot be undone on the client: the refetch below shows the real server state;
 *   4. when the last edit of the week settles, success or not, the overview is refetched. Refetching earlier would
 *      overwrite the optimistic state of edits still in flight. So every failure ends with a refetch.
 * A 412 is reported by the app's global handler (generic "someone changed this" toast plus refetch of the overview,
 * through `meta.invalidates`), a 428 as a bug; every other error gets a shift-specific message here.
 */
export function useShiftEdits(storeId: string, week: IsoWeek) {
  const queryClient = useQueryClient()
  const toast = useToast()
  const overviewKey = queryKeys.weekOverview(storeId, week.year, week.week)
  const mutationKey = queryKeys.shiftEdits(storeId, week.year, week.week)
  const pendingShiftIds = usePendingShiftIds(storeId, week)

  const setShifts = (update: (shifts: Shift[]) => Shift[]) =>
    queryClient.setQueryData<WeekPlan>(overviewKey, (plan) => plan && { ...plan, shifts: update(plan.shifts) })

  const mutation = useMutation<void, unknown, PlannedEdit, Context>({
    mutationKey,
    meta: { silent: true, invalidates: [overviewKey] },
    mutationFn: (edit) =>
      runShiftOps(edit.ops, {
        onSaved: (op, saved) => setShifts((shifts) => replaceShift(shifts, op.op === 'post' ? op.tempId : op.id, saved)),
      }),
    onMutate: async (edit) => {
      inflight(queryClient, mutationKey, +1)
      await queryClient.cancelQueries({ queryKey: overviewKey })
      const snapshot = queryClient.getQueryData<WeekPlan>(overviewKey)
      setShifts((shifts) => applyOps(shifts, edit.ops))
      return { snapshot }
    },
    onError: async (error, edit, context) => {
      // Only this edit's shifts go back: other edits may still be in flight with their own optimistic state.
      const touched = new Set(edit.touchedIds)
      const before = context?.snapshot?.shifts.filter((shift) => touched.has(shift.id)) ?? []
      setShifts((shifts) => [...shifts.filter((shift) => !touched.has(shift.id)), ...before])

      if (isApiError(error) && [401, 412, 428].includes(error.status)) return // handled globally
      const plan = queryClient.getQueryData<WeekPlan>(overviewKey) ?? context?.snapshot
      const employeeName = plan?.assignments.find((a) => a.id === edit.assignmentId)?.employeeName
      toast.error(await describeShiftError(error, { employeeName }))
    },
    onSettled: () => {
      if (inflight(queryClient, mutationKey, -1) === 0) return queryClient.invalidateQueries({ queryKey: overviewKey })
    },
  })

  const { mutate } = mutation
  const edit = useCallback(
    (intent: EditIntent): EditPlanResult => {
      const plan = queryClient.getQueryData<WeekPlan>(queryKeys.weekOverview(storeId, week.year, week.week))
      if (!plan) return { status: 'rejected', reason: 'NOT_FOUND' }
      const pendingIds = readPendingShiftIds(queryClient, storeId, { year: week.year, week: week.week })
      const result = planEdit(plan, intent, { pendingIds })
      if (result.status === 'ok') mutate(result)
      return result
    },
    [queryClient, mutate, storeId, week.year, week.week],
  )

  return { edit, pendingShiftIds, isSaving: pendingShiftIds.size > 0 }
}

/** Replaces the shift `id` (a temporary one after a POST) with the saved shift, keeping its position. */
function replaceShift(shifts: Shift[], id: string, saved: Shift): Shift[] {
  const index = shifts.findIndex((shift) => shift.id === id || shift.id === saved.id)
  const rest = shifts.filter((shift) => shift.id !== id && shift.id !== saved.id)
  if (index < 0) return [...rest, saved]
  return [...rest.slice(0, index), saved, ...rest.slice(index)]
}

// Shift edits of a week in flight, per query client. Counted synchronously in onMutate/onSettled so exactly one
// edit (the last to settle) refetches, even when two settle in the same tick.
const counters = new WeakMap<QueryClient, Map<string, number>>()

function inflight(queryClient: QueryClient, mutationKey: readonly unknown[], delta: number): number {
  const byKey = counters.get(queryClient) ?? new Map<string, number>()
  counters.set(queryClient, byKey)
  const key = JSON.stringify(mutationKey)
  const count = Math.max(0, (byKey.get(key) ?? 0) + delta)
  byKey.set(key, count)
  return count
}
