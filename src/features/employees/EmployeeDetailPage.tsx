import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { errorMessage } from '../../api/errorMessages'
import { hasStatus } from '../../api/errors'
import { employeeColor } from '../../domain/employeeColor'
import { formatHours } from '../../domain/hours'
import { Button } from '../../ui/Button'
import { useConfirm } from '../../ui/confirm'
import { EmptyState } from '../../ui/EmptyState'
import { ErrorState } from '../../ui/ErrorState'
import { FormError } from '../../ui/FormError'
import { LoadingState } from '../../ui/LoadingState'
import { useToast } from '../../ui/toast'
import { useDeleteEmployee, useEmployee } from './api'
import { Balance } from './Balance'
import { EmployeeFormDialog } from './EmployeeFormDialog'

export function EmployeeDetailPage() {
  const { employeeId = '' } = useParams()
  const employee = useEmployee(employeeId)
  const remove = useDeleteEmployee()
  const confirm = useConfirm()
  const toast = useToast()
  const navigate = useNavigate()
  const [editing, setEditing] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  if (employee.isPending) return <LoadingState label="Loading employee…" />
  if (employee.isError) {
    // 400 = the id is not even a valid UUID: as missing as a 404.
    if (hasStatus(employee.error, 404) || hasStatus(employee.error, 400)) {
      return (
        <EmptyState
          title="Employee not found"
          description="It may have been deleted, or the link is wrong."
          action={
            <Link to="/employees" className="text-sm font-medium text-blue-600 underline">
              Back to employees
            </Link>
          }
        />
      )
    }
    return <ErrorState message={errorMessage(employee.error)} onRetry={() => void employee.refetch()} />
  }

  const data = employee.data

  const onDelete = async () => {
    setDeleteError(null)
    const confirmed = await confirm({
      title: 'Delete employee?',
      message: `"${data.name}" will be permanently deleted. This cannot be undone.`,
      confirmLabel: 'Delete',
      destructive: true,
    })
    if (!confirmed) return
    remove.mutate(
      { id: data.id, version: data.version },
      {
        onSuccess: () => {
          toast.success(`Employee "${data.name}" deleted.`)
          // Leave first: the employee query is removed afterwards (see `useDeleteEmployee`), so this page never
          // flashes a loading or not-found state.
          void navigate('/employees', { replace: true })
        },
        // 412 is reported by the global handler (toast + refetch); the rest is explained here (409 included:
        // EMPLOYEE_HAS_ASSIGNMENTS / EMPLOYEE_HAS_BALANCE_MOVEMENTS).
        onError: (error) => {
          if (!hasStatus(error, 412)) setDeleteError(errorMessage(error))
        },
      },
    )
  }

  return (
    <section className="space-y-4">
      <Link to="/employees" className="text-sm text-blue-600 underline">
        All employees
      </Link>
      <div className="flex items-start justify-between gap-4">
        <h1 className="text-xl font-semibold text-slate-800">
          <span
            aria-hidden="true"
            className="mr-2 inline-block h-4 w-4 rounded-full align-middle"
            style={{ backgroundColor: employeeColor(data.id) }}
          />
          {data.name}
        </h1>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={() => setEditing(true)}>
            Edit
          </Button>
          <Button variant="danger" loading={remove.isPending} onClick={() => void onDelete()}>
            Delete
          </Button>
        </div>
      </div>

      <FormError message={deleteError} />

      <dl className="grid grid-cols-1 gap-4 rounded border border-slate-200 bg-white p-4 text-sm sm:grid-cols-3">
        <div>
          <dt className="font-medium text-slate-500">Email</dt>
          <dd className="text-slate-900">{data.email}</dd>
        </div>
        <div>
          <dt className="font-medium text-slate-500">Default contracted hours</dt>
          <dd className="text-slate-900">{formatHours(data.defaultContractedHours)}</dd>
        </div>
        <div>
          <dt className="font-medium text-slate-500">Current balance</dt>
          <dd>
            <Balance hours={data.currentBalance} />
          </dd>
        </div>
      </dl>

      {/* Balance history: the movements table and the manual adjustment form are built by issue #18. */}
      <section aria-labelledby="balance-history-heading" data-slot="balance-history" className="space-y-2">
        <h2 id="balance-history-heading" className="text-lg font-semibold text-slate-800">
          Balance history
        </h2>
        <p className="text-sm text-slate-600">The balance movements will appear here.</p>
      </section>

      {editing && (
        <EmployeeFormDialog
          employee={data}
          onClose={() => setEditing(false)}
          onSaved={(saved) => {
            toast.success(`Employee "${saved.name}" saved.`)
            setEditing(false)
          }}
        />
      )}
    </section>
  )
}
