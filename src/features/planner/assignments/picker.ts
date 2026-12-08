import type { Employee } from '../../../api/types'
import { formatHoursInput, hasAtMostTwoDecimals, parseHoursInput } from '../../../domain/hours'

/**
 * Employees that can still be assigned: not in `assignedEmployeeIds`, and whose name or email contains `query`
 * (case-insensitive, trimmed). The API has no search, so this runs on the full list. Keeps the server order.
 */
export function filterAssignable(employees: Employee[], assignedEmployeeIds: Iterable<string>, query: string): Employee[] {
  const assigned = new Set(assignedEmployeeIds)
  const needle = query.trim().toLowerCase()
  return employees.filter(
    (employee) =>
      !assigned.has(employee.id) &&
      (needle === '' || employee.name.toLowerCase().includes(needle) || employee.email.toLowerCase().includes(needle)),
  )
}

/** What the hours field shows when an employee is picked: their default contracted hours. */
export function defaultHoursText(employee: Employee): string {
  return formatHoursInput(employee.defaultContractedHours)
}

export type HoursValidation = { error?: string; hours?: number }

/**
 * Validates a contracted-hours field: a non-negative number with at most 2 decimals. Empty is allowed only when
 * `required` is false (the server then applies the employee's default); `hours` is `undefined` in that case.
 */
export function validateAssignmentHours(text: string, { required }: { required: boolean }): HoursValidation {
  if (text.trim() === '') return required ? { error: 'Contracted hours are required.' } : {}
  const hours = parseHoursInput(text)
  if (hours === null) return { error: 'Enter a number, for example 37.5.' }
  if (hours < 0 || hours > 168) return { error: 'Use between 0 and 168 hours.' }
  if (!hasAtMostTwoDecimals(hours)) return { error: 'Use at most 2 decimal places.' }
  return { hours }
}
