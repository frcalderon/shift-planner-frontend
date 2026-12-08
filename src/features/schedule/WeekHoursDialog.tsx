import { useState } from 'react'
import { errorMessage } from '../../api/errorMessages'
import { isApiError } from '../../api/errors'
import { useServerFieldErrors } from '../../api/formErrors'
import type { WeekPlan } from '../../domain/weekPlan'
import { Button } from '../../ui/Button'
import { FormError } from '../../ui/FormError'
import { Modal } from '../../ui/Modal'
import { useToast } from '../../ui/toast'
import { ScheduleConflictsDialog } from './ScheduleConflictsDialog'
import { conflictShiftIds } from './scheduleConflicts'
import { useSaveWeekOverride } from './weekOverrideApi'
import { WeeklyHoursEditor } from './WeeklyHoursEditor'
import { hasErrors, toWeeklyHours, unplacedServerErrors, validateWeeklyHours, type WeeklyHoursDraft } from './weeklyHours'

type Props = {
  plan: WeekPlan
  onClose: () => void
}

/** Edits the opening hours of one week, starting from the effective schedule (`PUT …/schedules/{year}/{week}`). */
export function WeekHoursDialog({ plan, onClose }: Props) {
  const [draft, setDraft] = useState<WeeklyHoursDraft>(plan.schedule)
  const [formError, setFormError] = useState<string | null>(null)
  const [conflicts, setConflicts] = useState<string[] | null>(null)
  const server = useServerFieldErrors()
  const toast = useToast()
  const save = useSaveWeekOverride(plan.storeId, plan.week)
  const saving = save.isPending
  const valid = !hasErrors(validateWeeklyHours(draft))

  const submit = () => {
    const hours = toWeeklyHours(draft)
    setFormError(null)
    server.clear()
    if (!hours) return
    save.mutate(hours, {
      onSuccess: () => {
        toast.success('Opening hours of this week saved.')
        onClose()
      },
      onError: (error) => {
        if (isApiError(error) && error.status === 409 && error.code === 'WEEK_CLOSED') {
          toast.error(errorMessage(error))
          onClose()
          return
        }
        // Every other failure keeps the dialog open; shift conflicts are listed on top of it.
        const shiftIds = conflictShiftIds(error)
        if (shiftIds) return setConflicts(shiftIds)
        if (!server.apply(error)) setFormError(errorMessage(error))
      },
    })
  }

  const unplaced = unplacedServerErrors(server.errors)

  return (
    <Modal title="Customize this week's hours" onClose={() => !saving && onClose()} closeOnBackdrop={false}>
      <div className="space-y-4">
        <p className="text-sm text-slate-600">
          These hours apply to this week only. The store's default hours stay as they are.
        </p>
        <FormError message={formError ?? (unplaced.length > 0 ? unplaced.join(' ') : null)} />
        <WeeklyHoursEditor
          value={draft}
          onChange={setDraft}
          serverErrors={server.errors}
          onEditField={server.clear}
          disabled={saving}
        />
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button loading={saving} disabled={!valid} onClick={submit}>
            Save hours
          </Button>
        </div>
      </div>
      {conflicts && (
        <ScheduleConflictsDialog
          storeId={plan.storeId}
          shiftIds={conflicts}
          week={plan.week}
          plan={plan}
          onClose={() => setConflicts(null)}
          onNavigate={onClose}
        />
      )}
    </Modal>
  )
}
