import { useState, type ReactNode } from 'react'
import { formatHours } from '../../../domain/hours'
import type { PlannerAssignment, WeekPlan } from '../../../domain/weekPlan'
import { Button } from '../../../ui/Button'
import { useConfirm } from '../../../ui/confirm'
import { useToast } from '../../../ui/toast'
import { AssignEmployeeDialog } from './AssignEmployeeDialog'
import { EditContractedHoursDialog } from './EditContractedHoursDialog'
import { useRemoveAssignment } from './useAssignmentMutations'

export type AssignmentControls = {
  /** The "Assign employee" button for the list header. */
  headerAction: ReactNode
  /** Contracted hours and edit / remove buttons of one row. */
  actions: (assignment: PlannerAssignment) => ReactNode
  /** Opens the assign dialog (the empty-state call to action). */
  openAssign: () => void
  /** The open dialog, if any: render it once next to the list. */
  dialogs: ReactNode
}

/** Everything the planner needs to manage the assignments of a week. Actions are disabled while the week is closed. */
export function useAssignmentControls(plan: WeekPlan): AssignmentControls {
  const [assigning, setAssigning] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const confirm = useConfirm()
  const toast = useToast()
  const remove = useRemoveAssignment(plan.storeId, plan.week)
  const editing = plan.assignments.find((assignment) => assignment.id === editingId) ?? null

  const onRemove = async (assignment: PlannerAssignment) => {
    const count = plan.shifts.filter((shift) => shift.assignmentId === assignment.id).length
    const consequence = count === 0 ? 'It has no shifts.' : `Its ${count === 1 ? '1 shift' : `${count} shifts`} will be deleted.`
    const confirmed = await confirm({
      title: 'Remove from this week?',
      message: `${assignment.employeeName} will be removed from this week. ${consequence} This cannot be undone.`,
      confirmLabel: 'Remove',
      destructive: true,
    })
    if (!confirmed) return
    // Failures (412 included) are reported by the global handler.
    remove.mutate(
      { id: assignment.id, version: assignment.version },
      { onSuccess: () => toast.success(`${assignment.employeeName} removed from this week.`) },
    )
  }

  return {
    headerAction: (
      <Button variant="secondary" disabled={plan.closed} onClick={() => setAssigning(true)}>
        Assign employee
      </Button>
    ),
    actions: (assignment) => (
      <>
        <span className="px-1 text-xs whitespace-nowrap text-slate-500">{formatHours(assignment.contractedHours)}</span>
        <Button
          variant="ghost"
          disabled={plan.closed}
          aria-label={`Edit hours of ${assignment.employeeName}`}
          onClick={() => setEditingId(assignment.id)}
        >
          Edit
        </Button>
        <Button
          variant="ghost"
          disabled={plan.closed || remove.isPending}
          aria-label={`Remove ${assignment.employeeName}`}
          onClick={() => void onRemove(assignment)}
        >
          Remove
        </Button>
      </>
    ),
    openAssign: () => setAssigning(true),
    dialogs: (
      <>
        {assigning && (
          <AssignEmployeeDialog
            storeId={plan.storeId}
            week={plan.week}
            assignedEmployeeIds={plan.assignments.map((assignment) => assignment.employeeId)}
            onClose={() => setAssigning(false)}
          />
        )}
        {editing && (
          <EditContractedHoursDialog
            storeId={plan.storeId}
            week={plan.week}
            assignment={editing}
            onClose={() => setEditingId(null)}
          />
        )}
      </>
    ),
  }
}
