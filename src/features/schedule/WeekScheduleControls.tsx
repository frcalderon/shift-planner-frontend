import { useState } from 'react'
import { errorMessage } from '../../api/errorMessages'
import type { WeekPlan } from '../../domain/weekPlan'
import { Button } from '../../ui/Button'
import { useConfirm } from '../../ui/confirm'
import { useToast } from '../../ui/toast'
import { ScheduleConflictsDialog } from './ScheduleConflictsDialog'
import { conflictShiftIds } from './scheduleConflicts'
import { scheduleBadge } from './weekOverride'
import { useRevertWeekOverride } from './weekOverrideApi'
import { WeekHoursDialog } from './WeekHoursDialog'

/**
 * Header controls for the opening hours of a week: a badge saying whether they are the default or a custom
 * override, and the buttons to customize or revert them. Disabled while the week is closed.
 */
export function WeekScheduleControls({ plan }: { plan: WeekPlan }) {
  const [editing, setEditing] = useState(false)
  const [conflicts, setConflicts] = useState<string[] | null>(null)
  const confirm = useConfirm()
  const toast = useToast()
  const revert = useRevertWeekOverride(plan.storeId, plan.week)
  const badge = scheduleBadge(plan.scheduleSource)
  const isOverride = plan.scheduleSource === 'OVERRIDE'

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
      },
      onError: (error) => {
        const shiftIds = conflictShiftIds(error)
        if (shiftIds) setConflicts(shiftIds)
        else toast.error(errorMessage(error))
      },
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

      {editing && <WeekHoursDialog plan={plan} onClose={() => setEditing(false)} />}
      {conflicts && (
        <ScheduleConflictsDialog
          storeId={plan.storeId}
          shiftIds={conflicts}
          week={plan.week}
          plan={plan}
          cause="revert"
          onClose={() => setConflicts(null)}
          onNavigate={() => setConflicts(null)}
        />
      )}
    </>
  )
}
