import { useState } from 'react'
import { errorMessage } from '../../../api/errorMessages'
import { useCan } from '../../../auth'
import { hasWeekEnded } from '../../../domain/closeWeek'
import type { WeekPlan } from '../../../domain/weekPlan'
import { Button } from '../../../ui/Button'
import { useToast } from '../../../ui/toast'
import { useCloseWeek } from './api'
import { closedLabel, NOT_ENDED_HINT } from './closedLabel'
import { CloseWeekDialog } from './CloseWeekDialog'

/**
 * Header control to close the week. A closed week shows who closed it and when (to every role); an open one offers
 * "Close week" to ADMINs only, disabled with an explanation until the week has ended. The backend has the last word
 * (WEEK_NOT_ENDED, WEEK_ALREADY_CLOSED, 403).
 */
export function CloseWeekControl({ plan }: { plan: WeekPlan }) {
  const canClose = useCan('week.close')
  const toast = useToast()
  const [confirming, setConfirming] = useState(false)
  const close = useCloseWeek(plan.storeId, plan.week)

  if (plan.closed) {
    return (
      <span className="rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-900">
        {closedLabel(plan)}
      </span>
    )
  }
  if (!canClose) return null

  const ended = hasWeekEnded(plan.week)

  const onConfirm = () =>
    close.mutate(undefined, {
      onSuccess: (closure) => {
        setConfirming(false)
        const count = closure.movements.length
        toast.success(
          count === 0
            ? 'Week closed. No balance movements were needed.'
            : `Week closed. ${count} balance movement${count === 1 ? '' : 's'} created.`,
        )
      },
      onError: (error) => {
        setConfirming(false)
        toast.error(errorMessage(error))
      },
    })

  return (
    <>
      <Button
        variant="secondary"
        disabled={!ended}
        aria-describedby={ended ? undefined : 'close-week-hint'}
        onClick={() => setConfirming(true)}
      >
        Close week
      </Button>
      {!ended && (
        <span id="close-week-hint" className="text-xs text-slate-500">
          {NOT_ENDED_HINT}
        </span>
      )}
      {confirming && (
        <CloseWeekDialog plan={plan} loading={close.isPending} onConfirm={onConfirm} onCancel={() => setConfirming(false)} />
      )}
    </>
  )
}
