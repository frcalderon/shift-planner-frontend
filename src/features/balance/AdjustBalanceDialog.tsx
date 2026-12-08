import { useId, useState, type FormEvent } from 'react'
import { errorMessage } from '../../api/errorMessages'
import { useServerFieldErrors } from '../../api/formErrors'
import { Button } from '../../ui/Button'
import { FormError } from '../../ui/FormError'
import { Modal } from '../../ui/Modal'
import { TextField } from '../../ui/TextField'
import { useToast } from '../../ui/toast'
import { formatSignedHours } from '../../domain/hours'
import { useCreateAdjustment } from './api'
import { REASON_MAX, validateAdjustmentForm, type AdjustmentFormErrors } from './validation'

type Props = { employeeId: string; onClose: () => void }

/** Manual adjustment form in a modal. Client validation mirrors the API; server field errors show by their input. */
export function AdjustBalanceDialog({ employeeId, onClose }: Props) {
  const [hours, setHours] = useState('')
  const [reason, setReason] = useState('')
  const [clientErrors, setClientErrors] = useState<AdjustmentFormErrors>({})
  const [formError, setFormError] = useState<string | null>(null)
  const server = useServerFieldErrors()
  const create = useCreateAdjustment(employeeId)
  const toast = useToast()
  const reasonId = useId()
  const saving = create.isPending

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const { errors, request } = validateAdjustmentForm({ hours, reason })
    setClientErrors(errors)
    setFormError(null)
    server.clear()
    if (!request) return
    create.mutate(request, {
      onSuccess: ({ movement }) => {
        toast.success(`Balance adjusted by ${formatSignedHours(movement.hours)}.`)
        onClose()
      },
      onError: (error) => {
        if (!server.apply(error)) setFormError(errorMessage(error))
      },
    })
  }

  const reasonError = clientErrors.reason ?? server.errors.reason
  return (
    <Modal title="Adjust balance" onClose={() => !saving && onClose()}>
      <form onSubmit={submit} noValidate className="space-y-4">
        <FormError message={formError} />
        <TextField
          label="Hours"
          hint="Positive adds hours owed to the employee, negative subtracts. Up to 2 decimals."
          required
          inputMode="decimal"
          autoComplete="off"
          value={hours}
          error={clientErrors.hours ?? server.errors.hours}
          onChange={(event) => {
            setHours(event.target.value)
            setClientErrors((current) => ({ ...current, hours: undefined }))
            server.clear('hours')
          }}
        />
        <div className="space-y-1">
          <label htmlFor={reasonId} className="block text-sm font-medium text-slate-700">
            Reason
            <span aria-hidden="true" className="text-red-600">
              {' '}
              *
            </span>
          </label>
          <textarea
            id={reasonId}
            required
            rows={3}
            maxLength={REASON_MAX + 50}
            value={reason}
            aria-invalid={reasonError ? true : undefined}
            aria-describedby={reasonError ? `${reasonId}-error` : undefined}
            className={`block w-full rounded border px-2 py-1.5 text-sm text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-1 ${
              reasonError ? 'border-red-600 focus-visible:outline-red-600' : 'border-slate-300 focus-visible:outline-slate-500'
            }`}
            onChange={(event) => {
              setReason(event.target.value)
              setClientErrors((current) => ({ ...current, reason: undefined }))
              server.clear('reason')
            }}
          />
          {reasonError && (
            <p id={`${reasonId}-error`} className="text-xs text-red-700">
              {reasonError}
            </p>
          )}
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" loading={saving}>
            Apply adjustment
          </Button>
        </div>
      </form>
    </Modal>
  )
}
