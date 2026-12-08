import { useState, type FormEvent } from 'react'
import { errorMessage } from '../../../api/errorMessages'
import { hasStatus, isApiError } from '../../../api/errors'
import { useServerFieldErrors } from '../../../api/formErrors'
import type { IsoWeek } from '../../../domain/isoWeek'
import { Button } from '../../../ui/Button'
import { ErrorState } from '../../../ui/ErrorState'
import { FormError } from '../../../ui/FormError'
import { LoadingState } from '../../../ui/LoadingState'
import { Modal } from '../../../ui/Modal'
import { TextField } from '../../../ui/TextField'
import { useToast } from '../../../ui/toast'
import { defaultHoursText, validateAssignmentHours } from './picker'
import { useAssignableEmployees } from './useAssignableEmployees'
import { useAssignEmployee } from './useAssignmentMutations'

type Props = {
  storeId: string
  week: IsoWeek
  /** Employees already assigned to this week: they are not offered. */
  assignedEmployeeIds: readonly string[]
  onClose: () => void
}

/** Pick an employee (client-side search) and optionally set the contracted hours (defaults to the employee's own). */
export function AssignEmployeeDialog({ storeId, week, assignedEmployeeIds, onClose }: Props) {
  const [query, setQuery] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [hours, setHours] = useState('')
  const [hoursError, setHoursError] = useState<string | undefined>()
  const [pickError, setPickError] = useState<string | undefined>()
  const [formError, setFormError] = useState<string | null>(null)
  const server = useServerFieldErrors()
  const toast = useToast()
  const { available, isPending, isError, refetch } = useAssignableEmployees(assignedEmployeeIds, query)
  const assign = useAssignEmployee(storeId, week)

  // Selection that was filtered out or got assigned by someone else is no longer a valid choice.
  const selected = available.find((employee) => employee.id === selectedId) ?? null

  const pick = (employeeId: string) => {
    const employee = available.find((candidate) => candidate.id === employeeId)
    setSelectedId(employeeId)
    setPickError(undefined)
    if (employee) setHours(defaultHoursText(employee))
    setHoursError(undefined)
    server.clear()
    setFormError(null)
  }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    setFormError(null)
    server.clear()
    if (!selected) {
      setPickError('Choose an employee.')
      return
    }
    const { error, hours: contractedHours } = validateAssignmentHours(hours, { required: false })
    setHoursError(error)
    if (error) return

    assign.mutate(
      { employeeId: selected.id, ...(contractedHours === undefined ? {} : { contractedHours }) },
      {
        onSuccess: () => {
          toast.success(`${selected.name} assigned.`)
          onClose()
        },
        onError: (failure) => {
          if (isApiError(failure) && failure.status === 409 && failure.code === 'EMPLOYEE_ALREADY_ASSIGNED') {
            // Probably a stale list: the week is refetched, which removes the employee from the picker.
            setPickError(errorMessage(failure))
            return
          }
          if (isApiError(failure) && failure.status === 409 && failure.code === 'WEEK_CLOSED') {
            toast.error(errorMessage(failure))
            onClose()
            return
          }
          // 412 is reported by the global handler; field errors go next to their input.
          if (!server.apply(failure) && !hasStatus(failure, 412)) setFormError(errorMessage(failure))
        },
      },
    )
  }

  const saving = assign.isPending

  return (
    <Modal title="Assign employee" onClose={() => !saving && onClose()}>
      <form onSubmit={submit} noValidate className="space-y-4">
        <FormError message={formError} />
        {isPending ? (
          <LoadingState label="Loading employees…" />
        ) : isError ? (
          <ErrorState message="The employees could not be loaded." onRetry={() => void refetch()} />
        ) : (
          <>
            <TextField
              label="Search employees"
              type="search"
              autoComplete="off"
              placeholder="Name or email"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            <fieldset aria-describedby={pickError ? 'assign-pick-error' : undefined}>
              <legend className="mb-1 text-sm font-medium text-slate-700">Employee</legend>
              {available.length === 0 ? (
                <p className="text-sm text-slate-500">
                  {query.trim() ? 'No employee matches your search.' : 'Every employee is already assigned to this week.'}
                </p>
              ) : (
                <ul className="max-h-56 space-y-1 overflow-y-auto rounded border border-slate-200 p-1">
                  {available.map((employee) => (
                    <li key={employee.id}>
                      <label className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-slate-100">
                        <input
                          type="radio"
                          name="employee"
                          value={employee.id}
                          checked={employee.id === selected?.id}
                          onChange={() => pick(employee.id)}
                        />
                        <span className="font-medium text-slate-900">{employee.name}</span>
                        <span className="truncate text-slate-500">{employee.email}</span>
                      </label>
                    </li>
                  ))}
                </ul>
              )}
              {pickError && (
                <p id="assign-pick-error" role="alert" className="mt-1 text-xs text-red-700">
                  {pickError}
                </p>
              )}
            </fieldset>
            <TextField
              label="Contracted hours"
              hint="Weekly hours, with up to 2 decimals. Leave empty to use the employee's default."
              inputMode="decimal"
              autoComplete="off"
              value={hours}
              error={hoursError ?? server.errors.contractedHours}
              onChange={(event) => {
                setHours(event.target.value)
                setHoursError(undefined)
                server.clear('contractedHours')
              }}
            />
          </>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" loading={saving} disabled={isPending || isError}>
            Assign
          </Button>
        </div>
      </form>
    </Modal>
  )
}
