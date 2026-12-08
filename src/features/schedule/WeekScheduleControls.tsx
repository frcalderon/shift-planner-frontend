import { useId, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { errorMessage } from '../../api/errorMessages'
import { queryKeys } from '../../api/queryKeys'
import type { WeekPlan } from '../../domain/weekPlan'
import { Button } from '../../ui/Button'
import { useConfirm } from '../../ui/confirm'
import { Modal } from '../../ui/Modal'
import { useToast } from '../../ui/toast'
import { describeOutOfHoursShift, scheduleBadge, shiftsOutsideHours, type OutOfHoursShift } from './weekOverride'
import { useRevertWeekOverride } from './weekOverrideApi'
import { WeekHoursDialog } from './WeekHoursDialog'

/**
 * Header controls for the opening hours of a week: a badge saying whether they are the default or a custom
 * override, and the buttons to customize or revert them. Disabled while the week is closed.
 */
export function WeekScheduleControls({ plan }: { plan: WeekPlan }) {
  const [editing, setEditing] = useState(false)
  const outsideId = useId()
  const [outside, setOutside] = useState<OutOfHoursShift[]>([])
  const queryClient = useQueryClient()
  const confirm = useConfirm()
  const toast = useToast()
  const revert = useRevertWeekOverride(plan.storeId, plan.week)
  const badge = scheduleBadge(plan.scheduleSource)
  const isOverride = plan.scheduleSource === 'OVERRIDE'

  // The backend will refuse hours that leave shifts outside (#17); until then say so after the fact.
  const warnAboutShifts = () => {
    const fresh = queryClient.getQueryData<WeekPlan>(queryKeys.weekOverview(plan.storeId, plan.week.year, plan.week.week))
    setOutside(fresh ? shiftsOutsideHours(fresh) : [])
  }

  const onRevert = async () => {
    const confirmed = await confirm({
      title: 'Revert to default hours?',
      message: "This week will use the store's default opening hours again. The custom hours of this week are lost.",
      confirmLabel: 'Revert',
      destructive: true,
    })
    if (!confirmed) return
    revert.mutate(undefined, {
      onSuccess: () => {
        toast.success('This week uses the default hours again.')
        warnAboutShifts()
      },
      onError: (error) => toast.error(errorMessage(error)),
    })
  }

  return (
    <>
      <span
        className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${
          badge.tone === 'highlight' ? 'border-blue-300 bg-blue-50 text-blue-900' : 'border-slate-300 bg-slate-50 text-slate-700'
        }`}
      >
        {badge.label}
      </span>
      <Button variant="secondary" disabled={plan.closed} onClick={() => setEditing(true)}>
        Customize this week's hours
      </Button>
      {isOverride && (
        <Button variant="ghost" disabled={plan.closed} loading={revert.isPending} onClick={() => void onRevert()}>
          Revert to default hours
        </Button>
      )}

      {editing && <WeekHoursDialog plan={plan} onClose={() => setEditing(false)} onSaved={warnAboutShifts} />}
      {outside.length > 0 && (
        <Modal title="Shifts outside the opening hours" describedBy={outsideId} onClose={() => setOutside([])}>
          <div className="space-y-4">
            <p id={outsideId} className="text-sm text-slate-700">
              {outside.length === 1 ? 'This shift is' : 'These shifts are'} no longer inside the opening hours of this week.
              Move or delete {outside.length === 1 ? 'it' : 'them'} in the planner.
            </p>
            <ul className="list-disc space-y-1 pl-5 text-sm text-slate-800">
              {outside.map((shift) => (
                <li key={shift.shiftId}>{describeOutOfHoursShift(shift)}</li>
              ))}
            </ul>
            <div className="flex justify-end">
              <Button onClick={() => setOutside([])}>Understood</Button>
            </div>
          </div>
        </Modal>
      )}
    </>
  )
}
