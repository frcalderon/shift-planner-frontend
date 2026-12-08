import { formatWeekLabel } from '../../../domain/isoWeek'
import { publishRecipients, type RecipientReason } from '../../../domain/publication'
import type { WeekPlan } from '../../../domain/weekPlan'
import { Button } from '../../../ui/Button'
import { Modal } from '../../../ui/Modal'

const REASON_LABEL: Record<RecipientReason, string> = {
  assigned: 'Assigned',
  changed: 'Changed',
  removed: 'Removed from the week',
}

type Props = {
  plan: WeekPlan
  loading: boolean
  onConfirm: () => void
  onCancel: () => void
}

/** Confirmation of publishing: lists who will be emailed, from the cached plan. */
export function PublishWeekDialog({ plan, loading, onConfirm, onCancel }: Props) {
  const recipients = publishRecipients(plan)
  const first = !plan.published

  return (
    <Modal
      title={first ? 'Publish this week?' : 'Publish changes?'}
      role="alertdialog"
      onClose={loading ? () => {} : onCancel}
      describedBy="publish-week-description"
    >
      <div className="space-y-4">
        <div id="publish-week-description" className="space-y-2 text-sm text-slate-700">
          <p>
            {first
              ? `Publishing ${formatWeekLabel(plan.week)} emails each assigned employee their schedule.`
              : `Publishing the changes of ${formatWeekLabel(plan.week)} emails only the employees whose schedule changed or who were removed.`}
          </p>
        </div>

        {recipients.length > 0 ? (
          <div className="space-y-1">
            <p className="text-sm font-medium text-slate-700">These employees will be emailed:</p>
            <ul aria-label="Recipients" className="space-y-1 text-sm">
              {recipients.map((r) => (
                <li key={`${r.reason}-${r.employeeId}`} className="flex gap-2">
                  <span>{r.employeeName}</span>
                  <span className="text-slate-500">({REASON_LABEL[r.reason]})</span>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <p className="text-sm text-slate-600">
            {first
              ? 'Nobody is assigned to this week, so no emails will be sent.'
              : 'Nothing has changed since the last publication: no emails will be sent.'}
          </p>
        )}

        <div className="flex justify-end gap-2">
          <Button variant="secondary" disabled={loading} onClick={onCancel}>
            Cancel
          </Button>
          <Button loading={loading} onClick={onConfirm}>
            {first ? 'Publish' : 'Publish changes'}
          </Button>
        </div>
      </div>
    </Modal>
  )
}
