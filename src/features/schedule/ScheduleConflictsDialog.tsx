import { useId, useMemo } from 'react'
import { Link } from 'react-router'
import { formatWeekLabel, type IsoWeek } from '../../domain/isoWeek'
import { formatTime } from '../../domain/time'
import { DAY_NAME } from '../../domain/types'
import type { WeekPlan } from '../../domain/weekPlan'
import { Button } from '../../ui/Button'
import { LoadingState } from '../../ui/LoadingState'
import { Modal } from '../../ui/Modal'
import { groupConflicts, shortId, type ConflictEntry } from './scheduleConflicts'
import { useConflictShifts } from './scheduleConflictsApi'

type Props = {
  storeId: string
  /** `shiftIds` of the 409 SCHEDULE_CONFLICTS_WITH_SHIFTS. */
  shiftIds: string[]
  /**
   * The week all the shifts belong to, when known (a week override or its revert only checks that week). The default
   * hours affect many weeks and the API does not say which, so the list is flat there.
   */
  week?: IsoWeek
  /** The loaded plan of `week`: its assignments give the employee name of each shift (`GET /shifts/{id}` has only the assignment id). */
  plan?: Pick<WeekPlan, 'assignments'>
  /** `revert` when the conflict comes from deleting the week override (there are no hours to change then). */
  cause?: 'hours' | 'revert'
  onClose: () => void
  /** Called when the user follows the link to the planner week (the dialogs above should close). */
  onNavigate?: () => void
}

function describe(entry: ConflictEntry): string {
  if (!entry.shift) return `Shift ${shortId(entry.id)} (details unavailable)`
  const { day, start, end } = entry.shift
  const when = `${DAY_NAME[day]} ${formatTime(start)}–${formatTime(end)}`
  return entry.employeeName ? `${entry.employeeName}, ${when}` : when
}

/**
 * Lists the shifts that stopped an opening-hours change (409 SCHEDULE_CONFLICTS_WITH_SHIFTS). The change was not
 * saved: the editor underneath keeps the user's values so they can adjust them or go and fix the shifts first.
 */
export function ScheduleConflictsDialog({ storeId, shiftIds, week, plan, cause = 'hours', onClose, onNavigate }: Props) {
  const descriptionId = useId()
  const shifts = useConflictShifts(shiftIds)

  const groups = useMemo(() => {
    const names = new Map(plan?.assignments.map((assignment) => [assignment.id, assignment.employeeName]))
    return groupConflicts(
      (shifts.data ?? []).map(({ id, shift }) => ({
        id,
        shift,
        week,
        employeeName: shift ? names.get(shift.assignmentId) : undefined,
      })),
    )
  }, [shifts.data, plan, week])

  const planner = (target: IsoWeek) => `/stores/${storeId}/weeks/${target.year}/${target.week}`
  const count = shiftIds.length

  return (
    <Modal title="Shifts outside the new opening hours" describedBy={descriptionId} onClose={onClose}>
      <div className="space-y-4">
        <p id={descriptionId} className="text-sm text-slate-700">
          {cause === 'revert'
            ? `The week was not reverted: with the default hours ${count === 1 ? 'this shift' : `these ${count} shifts`} would fall outside the opening hours. Move or delete ${count === 1 ? 'it' : 'them'} in the planner first.`
            : `The hours were not saved: ${count === 1 ? 'this shift' : `these ${count} shifts`} would fall outside them. Change the hours, or move or delete the shifts in the planner first.`}
        </p>
        {shifts.isPending && <LoadingState label="Loading the affected shifts…" />}
        {groups.map((group) => (
          <section key={group.week ? `${group.week.year}-${group.week.week}` : 'unknown'} className="space-y-1">
            {group.week && (
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-800">{formatWeekLabel(group.week)}</h3>
                <Link to={planner(group.week)} onClick={onNavigate} className="text-sm text-blue-600 underline">
                  Open this week in the planner
                </Link>
              </div>
            )}
            <ul className="list-disc space-y-1 pl-5 text-sm text-slate-800">
              {group.entries.map((entry) => (
                <li key={entry.id}>{describe(entry)}</li>
              ))}
            </ul>
          </section>
        ))}
        <div className="flex justify-end">
          <Button onClick={onClose}>Understood</Button>
        </div>
      </div>
    </Modal>
  )
}
