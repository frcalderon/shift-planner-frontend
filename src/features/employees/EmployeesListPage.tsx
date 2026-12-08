import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { errorMessage } from '../../api/errorMessages'
import { useCan } from '../../auth'
import { employeeColor } from '../../domain/employeeColor'
import { formatHours } from '../../domain/hours'
import { Button } from '../../ui/Button'
import { EmptyState } from '../../ui/EmptyState'
import { ErrorState } from '../../ui/ErrorState'
import { LoadingState } from '../../ui/LoadingState'
import { Pagination } from '../../ui/Pagination'
import { useToast } from '../../ui/toast'
import { useEmployees } from './api'
import { Balance } from './Balance'
import { EmployeeFormDialog } from './EmployeeFormDialog'

/** The URL carries the page 1-based (`/employees?page=2`) so it survives navigating to an employee and back. */
function pageFromParams(params: URLSearchParams): number {
  const value = Number(params.get('page'))
  return Number.isInteger(value) && value >= 1 ? value - 1 : 0
}

export function EmployeesPage() {
  const [params, setParams] = useSearchParams()
  const page = pageFromParams(params)
  const employees = useEmployees(page)
  const canCreate = useCan('employee.create')
  const [creating, setCreating] = useState(false)
  const navigate = useNavigate()
  const toast = useToast()

  const goToPage = (next: number) => setParams(next > 0 ? { page: String(next + 1) } : {})
  const totalPages = employees.data?.page.totalPages ?? 0

  // After deleting the last item of the last page the requested page no longer exists: go back to the last one.
  useEffect(() => {
    if (employees.data && employees.data.content.length === 0 && page > 0) {
      setParams(totalPages > 1 ? { page: String(totalPages) } : {}, { replace: true })
    }
  }, [employees.data, page, totalPages, setParams])

  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold text-slate-800">Employees</h1>
        {canCreate && <Button onClick={() => setCreating(true)}>New employee</Button>}
      </div>

      {employees.isPending ? (
        <LoadingState label="Loading employees…" />
      ) : employees.isError ? (
        <ErrorState message={errorMessage(employees.error)} onRetry={() => void employees.refetch()} />
      ) : employees.data.content.length === 0 ? (
        <EmptyState
          title="No employees yet"
          description={
            canCreate ? 'Create the first employee to start assigning shifts.' : 'Ask an administrator to create employees.'
          }
          action={canCreate ? <Button onClick={() => setCreating(true)}>Create an employee</Button> : undefined}
        />
      ) : (
        <>
          <div className="overflow-x-auto rounded border border-slate-200 bg-white">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th scope="col" className="px-4 py-2 font-medium">
                    Name
                  </th>
                  <th scope="col" className="px-4 py-2 font-medium">
                    Email
                  </th>
                  <th scope="col" className="px-4 py-2 text-right font-medium">
                    Contracted hours
                  </th>
                  <th scope="col" className="px-4 py-2 text-right font-medium">
                    Balance
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {employees.data.content.map((employee) => (
                  <tr key={employee.id} className="hover:bg-slate-50">
                    <td className="px-4 py-2">
                      <span
                        aria-hidden="true"
                        className="mr-2 inline-block h-3 w-3 rounded-full align-middle"
                        style={{ backgroundColor: employeeColor(employee.id) }}
                      />
                      <Link to={`/employees/${employee.id}`} className="font-medium text-blue-700 underline">
                        {employee.name}
                      </Link>
                    </td>
                    <td className="px-4 py-2 text-slate-700">{employee.email}</td>
                    <td className="px-4 py-2 text-right tabular-nums text-slate-900">
                      {formatHours(employee.defaultContractedHours)}
                    </td>
                    <td className="px-4 py-2 text-right">
                      <Balance hours={employee.currentBalance} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination
            page={page}
            totalPages={totalPages}
            onPageChange={goToPage}
            disabled={employees.isPlaceholderData}
          />
        </>
      )}

      {creating && (
        <EmployeeFormDialog
          onClose={() => setCreating(false)}
          onSaved={(employee) => {
            toast.success(`Employee "${employee.name}" created.`)
            setCreating(false)
            void navigate(`/employees/${employee.id}`)
          }}
        />
      )}
    </section>
  )
}
