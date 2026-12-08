import type { WeekPlan } from '../../../domain/weekPlan'

/** Employees that were in the published plan and are no longer assigned: the next publication emails them. */
export function RemovedEmployees({ employees }: { employees: WeekPlan['removedEmployees'] }) {
  if (employees.length === 0) return null
  return (
    <section aria-label="Removed employees" className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
      <h2 className="mb-1 font-semibold">Removed since publication</h2>
      <p className="mb-2 text-xs">They will be notified when you publish the changes.</p>
      <ul className="list-inside list-disc">
        {employees.map((employee) => (
          <li key={employee.employeeId}>{employee.employeeName}</li>
        ))}
      </ul>
    </section>
  )
}
