import { useState } from 'react'
import { errorMessage } from '../../../api/errorMessages'
import { useCan } from '../../../auth'
import { hasWeekEnded } from '../../../domain/closeWeek'
import { publicationState, publishLabel } from '../../../domain/publication'
import type { WeekPlan } from '../../../domain/weekPlan'
import { Button } from '../../../ui/Button'
import { useToast } from '../../../ui/toast'
import { usePublishWeek } from './api'
import { notifiedMessage, publicationLabel } from './publicationLabel'
import { PublishWeekDialog } from './PublishWeekDialog'

/**
 * Publication badge plus the Publish / "Publish changes" button. Disabled (with a reason) for closed or ended weeks.
 * A published week with nothing pending still allows publishing: the confirmation says no emails will be sent.
 */
export function PublishWeekControl({ plan }: { plan: WeekPlan }) {
  const canPublish = useCan('week.publish')
  const toast = useToast()
  const [confirming, setConfirming] = useState(false)
  const publish = usePublishWeek(plan.storeId, plan.week)
  const pending = publicationState(plan) === 'changes-pending'

  const badgeClass = pending
    ? 'border-amber-300 bg-amber-50 text-amber-900'
    : plan.published
      ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
      : 'border-slate-300 bg-slate-50 text-slate-700'
  const badge = (
    <span className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${badgeClass}`}>{publicationLabel(plan)}</span>
  )

  if (!canPublish) return badge

  const reason = plan.closed ? 'This week is closed' : hasWeekEnded(plan.week) ? 'This week has already ended' : null

  const onConfirm = () =>
    publish.mutate(undefined, {
      onSuccess: (result) => {
        setConfirming(false)
        toast.success(notifiedMessage(result.notifiedEmployeeIds.length))
      },
      onError: (error) => {
        setConfirming(false)
        toast.error(errorMessage(error))
      },
    })

  return (
    <>
      {badge}
      <Button
        variant="secondary"
        disabled={reason !== null}
        aria-describedby={reason ? 'publish-week-hint' : undefined}
        onClick={() => setConfirming(true)}
      >
        {publishLabel(plan)}
      </Button>
      {reason && (
        <span id="publish-week-hint" className="text-xs text-slate-500">
          {reason}
        </span>
      )}
      {confirming && (
        <PublishWeekDialog plan={plan} loading={publish.isPending} onConfirm={onConfirm} onCancel={() => setConfirming(false)} />
      )}
    </>
  )
}
