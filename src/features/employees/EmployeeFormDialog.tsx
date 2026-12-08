import { useState, type FormEvent } from 'react'
import { errorMessage } from '../../api/errorMessages'
import { hasStatus, isApiError } from '../../api/errors'
import { useServerFieldErrors } from '../../api/formErrors'
import type { Employee } from '../../api/types'
import { formatHoursInput } from '../../domain/hours'
import { Button } from '../../ui/Button'
import { FormError } from '../../ui/FormError'
import { Modal } from '../../ui/Modal'
import { TextField } from '../../ui/TextField'
import { useCreateEmployee, useUpdateEmployee } from './api'
import { EMAIL_MAX, NAME_MAX, validateEmployeeForm, type EmployeeFormErrors } from './validation'

type Props = {
  /** The employee to edit; omit to create one. */
  employee?: Employee
  onClose: () => void
  onSaved: (employee: Employee) => void
}

/** Create/edit form in a modal. Client validation mirrors the API; server field errors show next to their input. */
export function EmployeeFormDialog({ employee, onClose, onSaved }: Props) {
  const [name, setName] = useState(employee?.name ?? '')
  const [email, setEmail] = useState(employee?.email ?? '')
  const [hours, setHours] = useState(employee ? formatHoursInput(employee.defaultContractedHours) : '')
  const [clientErrors, setClientErrors] = useState<EmployeeFormErrors>({})
  const [emailTaken, setEmailTaken] = useState<string | undefined>()
  const [formError, setFormError] = useState<string | null>(null)
  const server = useServerFieldErrors()
  const create = useCreateEmployee()
  const update = useUpdateEmployee()
  const saving = create.isPending || update.isPending
  const title = employee ? 'Edit employee' : 'New employee'

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const { errors, request } = validateEmployeeForm({ name, email, defaultContractedHours: hours })
    setClientErrors(errors)
    setFormError(null)
    setEmailTaken(undefined)
    server.clear()
    if (!request) return

    const options = {
      onSuccess: onSaved,
      onError: (error: unknown) => {
        if (isApiError(error) && error.status === 409 && error.code === 'EMPLOYEE_EMAIL_TAKEN') {
          setEmailTaken(errorMessage(error))
          return
        }
        // 412 is reported by the global handler (toast + refetch); other non-field problems go in the banner.
        if (!server.apply(error) && !hasStatus(error, 412)) setFormError(errorMessage(error))
      },
    }
    // The version is read at submit time: after a 412 the refetched employee carries the new one.
    if (employee) update.mutate({ id: employee.id, version: employee.version, body: request }, options)
    else create.mutate(request, options)
  }

  return (
    <Modal title={title} onClose={() => !saving && onClose()}>
      <form onSubmit={submit} noValidate className="space-y-4">
        <FormError message={formError} />
        <TextField
          label="Name"
          required
          maxLength={NAME_MAX + 50}
          autoComplete="off"
          value={name}
          error={clientErrors.name ?? server.errors.name}
          onChange={(event) => {
            setName(event.target.value)
            setClientErrors((current) => ({ ...current, name: undefined }))
            server.clear('name')
          }}
        />
        <TextField
          label="Email"
          type="email"
          required
          maxLength={EMAIL_MAX + 50}
          autoComplete="off"
          value={email}
          error={clientErrors.email ?? emailTaken ?? server.errors.email}
          onChange={(event) => {
            setEmail(event.target.value)
            setClientErrors((current) => ({ ...current, email: undefined }))
            setEmailTaken(undefined)
            server.clear('email')
          }}
        />
        <TextField
          label="Default contracted hours"
          hint="Weekly hours, from 0 to 168, with up to 2 decimals."
          required
          inputMode="decimal"
          autoComplete="off"
          value={hours}
          error={clientErrors.defaultContractedHours ?? server.errors.defaultContractedHours}
          onChange={(event) => {
            setHours(event.target.value)
            setClientErrors((current) => ({ ...current, defaultContractedHours: undefined }))
            server.clear('defaultContractedHours')
          }}
        />
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" loading={saving}>
            {employee ? 'Save changes' : 'Create employee'}
          </Button>
        </div>
      </form>
    </Modal>
  )
}
