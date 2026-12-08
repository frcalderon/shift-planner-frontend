import { useMemo } from 'react'
import { closurePreview } from '../../../domain/closeWeek'
import { formatHours } from '../../../domain/hours'
import { formatWeekLabel } from '../../../domain/isoWeek'
import type { WeekPlan } from '../../../domain/weekPlan'
import { Button } from '../../../ui/Button'
import { Modal } from '../../../ui/Modal'
import { DifferenceText } from '../stats/DifferenceText'

type Props = {
  plan: WeekPlan
  loading: boolean
  onConfirm: () => void
  onCancel: () => void
}

/** Confirmation of closing a week: previews the balance movements it will create, from the cached plan. */
export function CloseWeekDialog({ plan, loading, onConfirm, onCancel }: Props) {
  const rows = useMemo(() => closurePreview(plan), [plan])

  return (
    <Modal title="Close this week?" role="alertdialog" onClose={loading ? () => {} : onCancel} describedBy="close-week-description">
      <div className="space-y-4">
        <div id="close-week-description" className="space-y-2 text-sm text-slate-700">
          <p>
            Closing {formatWeekLabel(plan.week)} locks it for good: shifts, assignments and the opening hours of this week can no
            longer be changed, and it cannot be reopened.
          </p>
          <p>Employees will receive their schedule by email.</p>
        </div>

        {rows.length > 0 ? (
          <div className="space-y-2">
            <p className="text-sm font-medium text-slate-700">These balance movements will be created:</p>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <caption className="sr-only">Balance movements created by closing the week</caption>
                <thead>
                  <tr className="text-left text-xs text-slate-500">
                    <th scope="col" className="py-1 pr-3 font-medium">Employee</th>
                    <th scope="col" className="px-3 py-1 text-right font-medium">Planned</th>
                    <th scope="col" className="px-3 py-1 text-right font-medium">Contracted</th>
                    <th scope="col" className="px-3 py-1 text-right font-medium">Difference</th>
                    <th scope="col" className="py-1 pl-3 font-medium">Balance</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.assignmentId} className="border-t border-slate-100">
                      <th scope="row" className="py-1 pr-3 text-left font-normal">{row.employeeName}</th>
                      <td className="px-3 py-1 text-right tabular-nums">{formatHours(row.planned)}</td>
                      <td className="px-3 py-1 text-right tabular-nums">{formatHours(row.contracted)}</td>
                      <td className="px-3 py-1 text-right tabular-nums"><DifferenceText hours={row.difference} /></td>
                      <td className="py-1 pl-3 text-slate-600">
                        {row.difference > 0 ? 'Will be added to the balance' : 'Will be subtracted from the balance'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-xs text-slate-500">Employees exactly on their contracted hours create no movement.</p>
          </div>
        ) : (
          <p className="text-sm text-slate-600">
            No balance movements will be created: every employee is exactly on their contracted hours (or nobody is assigned).
          </p>
        )}

        <div className="flex justify-end gap-2">
          <Button variant="secondary" disabled={loading} onClick={onCancel}>
            Cancel
          </Button>
          <Button variant="danger" loading={loading} onClick={onConfirm}>
            Close week
          </Button>
        </div>
      </div>
    </Modal>
  )
}
