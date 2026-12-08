import { useState, type FormEvent } from 'react'
import { errorMessage } from '../../../api/errorMessages'
import { hasStatus, isApiError } from '../../../api/errors'
import { useServerFieldErrors } from '../../../api/formErrors'
import { formatHoursInput } from '../../../domain/hours'
import type { IsoWeek } from '../../../domain/isoWeek'
import type { PlannerAssignment } from '../../../domain/weekPlan'
import { Button } from '../../../ui/Button'
import { FormError } from '../../../ui/FormError'
import { Modal } from '../../../ui/Modal'
import { TextField } from '../../../ui/TextField'
import { useToast } from '../../../ui/toast'
import { validateAssignmentHours } from './picker'
import { useUpdateAssignment } from './useAssignmentMutations'

type Props = { storeId: string; week: IsoWeek; assignment: PlannerAssignment; onClose: () => void }

/** Edits the contracted hours of one assignment (PUT with `If-Match`; the version is read at submit time). */
export function EditContractedHoursDialog({ storeId, week, assignment, onClose }: Props) {
  const [hours, setHours] = useState(formatHoursInput(assignment.contractedHours))
  const [clientError, setClientError] = useState<string | undefined>()
  const [formError, setFormError] = useState<string | null>(null)
  const server = useServerFieldErrors()
  const toast = useToast()
  const update = useUpdateAssignment(storeId, week)
  const saving = update.isPending

  const submit = (event: FormEvent) => {
    event.preventDefault()
    setFormError(null)
    server.clear()
    const { error, hours: contractedHours } = validateAssignmentHours(hours, { required: true })
    setClientError(error)
    if (error || contractedHours === undefined) return

    update.mutate(
      { id: assignment.id, version: assignment.version, contractedHours },
      {
        onSuccess: () => {
          toast.success(`Contracted hours of ${assignment.employeeName} updated.`)
          onClose()
        },
        onError: (failure) => {
          if (isApiError(failure) && failure.status === 409 && failure.code === 'WEEK_CLOSED') {
            toast.error(errorMessage(failure))
            onClose()
            return
          }
          // 412 is reported by the global handler (toast + refetch): the reopened dialog carries the new version.
          if (hasStatus(failure, 412)) {
            onClose()
            return
          }
          if (!server.apply(failure)) setFormError(errorMessage(failure))
        },
      },
    )
  }

  return (
    <Modal title={`Contracted hours of ${assignment.employeeName}`} onClose={() => !saving && onClose()}>
      <form onSubmit={submit} noValidate className="space-y-4">
        <FormError message={formError} />
        <TextField
          label="Contracted hours"
          hint="Weekly hours, with up to 2 decimals."
          required
          inputMode="decimal"
          autoComplete="off"
          value={hours}
          error={clientError ?? server.errors.contractedHours}
          onChange={(event) => {
            setHours(event.target.value)
            setClientError(undefined)
            server.clear('contractedHours')
          }}
        />
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" loading={saving}>
            Save changes
          </Button>
        </div>
      </form>
    </Modal>
  )
}
