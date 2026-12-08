import { api, ifMatch } from '../../../api/client'
import { hasStatus } from '../../../api/errors'
import { shiftFromWire, shiftToCreateRequest, shiftToUpdateRequest } from '../../../api/mappers'
import type { ShiftOp } from '../../../domain/editPlan'
import type { Shift } from '../../../domain/types'

export type RunShiftOpsCallbacks = {
  /** After each PUT or POST: the shift as the server stored it (new `version`, real id after a POST). */
  onSaved?: (op: Extract<ShiftOp, { op: 'put' | 'post' }>, shift: Shift) => void
  /** After each DELETE that left the shift gone on the server (204, or 404: already deleted). */
  onDeleted?: (op: Extract<ShiftOp, { op: 'delete' }>) => void
}

/**
 * Sends the ops of a planned edit one after another, in the given order (`planEdit` puts every DELETE first,
 * then the survivor's PUT or the POST: the backend rejects overlaps, so the order is part of the contract).
 * Stops at the first failure and throws its error (`ApiError`, `NetworkError`, ...): earlier ops stay done.
 *
 * A 404 on a DELETE means the shift is already gone (someone else deleted it): that is the wanted outcome, so
 * the run continues. A 404 on a PUT is a failure (the shift to keep no longer exists).
 */
export async function runShiftOps(ops: ShiftOp[], { onSaved, onDeleted }: RunShiftOpsCallbacks = {}): Promise<void> {
  for (const op of ops) {
    if (op.op === 'delete') {
      try {
        await api.delete('/shifts/{id}', { params: { path: { id: op.id }, header: ifMatch(op.version) } })
      } catch (error) {
        if (!hasStatus(error, 404)) throw error
      }
      onDeleted?.(op)
    } else if (op.op === 'put') {
      const body = shiftToUpdateRequest({ day: op.day, ...op.range })
      const saved = await api.put('/shifts/{id}', { params: { path: { id: op.id }, header: ifMatch(op.version) }, body })
      onSaved?.(op, shiftFromWire(saved))
    } else {
      const body = shiftToCreateRequest({ assignmentId: op.assignmentId, day: op.day, ...op.range })
      const saved = await api.post('/shifts', { body })
      onSaved?.(op, shiftFromWire(saved))
    }
  }
}
