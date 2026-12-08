import { useCallback, type ReactNode } from 'react'
import { WeekGrid } from '../../../components/WeekGrid'
import type { GridLane } from '../../../components/gridTypes'
import type { DragPreview, EditIntent } from '../../../domain/editIntent'
import { planEdit, type EditRejection } from '../../../domain/editPlan'
import { formatTime } from '../../../domain/time'
import { DAY_NAME, type DayOfWeek } from '../../../domain/types'
import type { WeekPlan } from '../../../domain/weekPlan'
import { useConfirm } from '../../../ui/confirm'
import { useToast } from '../../../ui/toast'
import { useShiftEdits } from './useShiftEdits'

type Props = {
  plan: WeekPlan
  lanes: GridLane[]
  /** Painting creates shifts for this assignment; without one the grid is read-only. */
  activeAssignmentId: string | null
  onPreviewChange?: (preview: DragPreview) => void
  dayHeaderExtra?: (day: DayOfWeek) => ReactNode
}

const REJECTION_MESSAGES: Record<EditRejection, string> = {
  WEEK_CLOSED: 'This week is closed and can no longer be changed.',
  NOT_FOUND: 'This shift no longer exists.',
  INVALID_RANGE: 'Shifts must be on the 15-minute grid.',
  CLOSED_DAY: 'The store is closed that day.',
  OUTSIDE_HOURS: 'The shift is outside the store opening hours.',
  PENDING: 'Saving, try again in a moment.',
}

/**
 * The week grid wired to the shifts API (`useShiftEdits`): drops become requests, blocks with a request in flight
 * are locked, a preview that would be rejected turns red and is not dropped, and deleting asks for confirmation.
 * Moves stay within their day (the grid has no cross-day drag).
 */
export function EditableWeekGrid({ plan, lanes, activeAssignmentId, onPreviewChange, dayHeaderExtra }: Props) {
  const { edit, pendingShiftIds } = useShiftEdits(plan.storeId, plan.week)
  const confirm = useConfirm()
  const toast = useToast()

  const run = useCallback(
    (intent: EditIntent) => {
      const result = edit(intent)
      if (result.status === 'rejected') toast.info(REJECTION_MESSAGES[result.reason], { id: 'shift-edit-rejected' })
    },
    [edit, toast],
  )

  const onIntent = useCallback(
    async (intent: EditIntent) => {
      if (intent.kind !== 'delete') return run(intent)
      const shift = plan.shifts.find((s) => s.id === intent.shiftId)
      if (!shift) return
      const name = plan.assignments.find((a) => a.id === shift.assignmentId)?.employeeName ?? 'this employee'
      const confirmed = await confirm({
        title: 'Delete shift',
        message: `Delete ${name}'s shift on ${DAY_NAME[shift.day]} ${formatTime(shift.start)}–${formatTime(shift.end)}?`,
        confirmLabel: 'Delete',
        destructive: true,
      })
      if (confirmed) run(intent)
    },
    [plan.shifts, plan.assignments, confirm, run],
  )

  // Same rules as the drop itself: a preview is valid unless `planEdit` would reject it.
  const planPreview = useCallback(
    (preview: NonNullable<DragPreview>) => {
      const intent: EditIntent = preview.shiftId
        ? { kind: 'update', shiftId: preview.shiftId, range: preview.range }
        : { kind: 'create', assignmentId: preview.assignmentId, day: preview.day, range: preview.range }
      return planEdit(plan, intent, { pendingIds: pendingShiftIds, newId: () => 'tmp-preview' })
    },
    [plan, pendingShiftIds],
  )
  const validatePreview = useCallback((preview: NonNullable<DragPreview>) => planPreview(preview).status !== 'rejected', [planPreview])

  // A red drop is cancelled by the grid: say why (toasts are announced politely).
  const onDropRejected = useCallback(
    (preview: NonNullable<DragPreview>) => {
      const result = planPreview(preview)
      if (result.status === 'rejected') toast.info(REJECTION_MESSAGES[result.reason], { id: 'shift-edit-rejected' })
    },
    [planPreview, toast],
  )

  // The page only hears about previews that would be accepted (live stats ignore the red ones).
  const reportPreview = useCallback(
    (preview: DragPreview) => onPreviewChange?.(preview && validatePreview(preview) ? preview : null),
    [onPreviewChange, validatePreview],
  )

  return (
    <WeekGrid
      schedule={plan.schedule}
      shifts={plan.shifts}
      lanes={lanes}
      activeAssignmentId={activeAssignmentId}
      readOnly={plan.closed || activeAssignmentId === null}
      pendingShiftIds={pendingShiftIds}
      onIntent={(intent) => void onIntent(intent)}
      onPreviewChange={onPreviewChange ? reportPreview : undefined}
      dayHeaderExtra={dayHeaderExtra}
      validatePreview={validatePreview}
      onDropRejected={onDropRejected}
    />
  )
}
