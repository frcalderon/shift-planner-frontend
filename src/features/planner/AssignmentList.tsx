import type { ReactNode } from 'react'
import { employeeColor } from '../../domain/employeeColor'
import type { PlannerAssignment } from '../../domain/weekPlan'

type Props = {
  assignments: PlannerAssignment[]
  activeAssignmentId: string | null
  onSelect: (assignmentId: string) => void
  /** Content next to the title (for instance the "Assign employee" button). */
  headerAction?: ReactNode
  /** Per-row actions (for instance edit and remove). */
  actions?: (assignment: PlannerAssignment) => ReactNode
  /** Content under each row (the live stats of #17). */
  rowExtra?: (assignment: PlannerAssignment) => ReactNode
}

/** The employees assigned to the week; the selected one is the one painted shifts belong to. */
export function AssignmentList({ assignments, activeAssignmentId, onSelect, headerAction, actions, rowExtra }: Props) {
  return (
    <section aria-label="Assigned employees" className="rounded-lg border border-slate-200 bg-white p-4">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-slate-700">Employees</h2>
        {headerAction}
      </div>
      <ul className="space-y-1">
        {assignments.map((assignment) => {
          const active = assignment.id === activeAssignmentId
          return (
            <li key={assignment.id}>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  aria-pressed={active}
                  onClick={() => onSelect(assignment.id)}
                  className={`flex min-w-0 flex-1 items-center gap-2 rounded px-2 py-1.5 text-left text-sm ${
                    active ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: employeeColor(assignment.employeeId) }}
                    aria-hidden
                  />
                  <span className="truncate">{assignment.employeeName}</span>
                  {assignment.changedSincePublication && (
                    <span
                      className={`shrink-0 rounded-full px-1.5 text-xs font-medium ${active ? 'bg-amber-200 text-amber-950' : 'bg-amber-100 text-amber-900'}`}
                    >
                      Changed
                    </span>
                  )}
                </button>
                {actions?.(assignment)}
              </div>
              {rowExtra && <div className="pl-6">{rowExtra(assignment)}</div>}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
