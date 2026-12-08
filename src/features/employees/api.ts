import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, ifMatch } from '../../api/client'
import { queryKeys } from '../../api/queryKeys'
import type { Employee, EmployeeRequest } from '../../api/types'

export const EMPLOYEES_PAGE_SIZE = 20

/** One page of employees (0-based `page`), sorted by the server. Keeps the previous page while the next loads. */
export function useEmployees(page: number, size = EMPLOYEES_PAGE_SIZE) {
  return useQuery({
    queryKey: queryKeys.employeesPage(page, size),
    queryFn: () => api.get('/employees', { params: { query: { page, size } } }),
    placeholderData: keepPreviousData,
  })
}

/** One employee. The screen shows 404 itself, so no global error toast. */
export function useEmployee(employeeId: string) {
  return useQuery({
    queryKey: queryKeys.employee(employeeId),
    queryFn: () => api.get('/employees/{id}', { params: { path: { id: employeeId } } }),
    meta: { silent: true },
  })
}

/** Forms show the failure themselves (field errors, banner), so no global toast. */
export function useCreateEmployee() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (body: EmployeeRequest) => api.post('/employees', { body }),
    meta: { silent: true },
    onSuccess: (employee) => {
      queryClient.setQueryData(queryKeys.employee(employee.id), employee)
      return queryClient.invalidateQueries({ queryKey: queryKeys.employees })
    },
  })
}

export type UpdateEmployeeVariables = { id: string; version: number; body: EmployeeRequest }

/** PUT with `If-Match`. A 412 refetches the employees (global handler, `meta.invalidates`) and toasts. */
export function useUpdateEmployee() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, version, body }: UpdateEmployeeVariables) =>
      api.put('/employees/{id}', { params: { path: { id }, header: ifMatch(version) }, body }),
    meta: { silent: true, invalidates: [queryKeys.employees] },
    onSuccess: (employee: Employee) => {
      queryClient.setQueryData(queryKeys.employee(employee.id), employee)
      return queryClient.invalidateQueries({ queryKey: queryKeys.employees })
    },
  })
}

export type DeleteEmployeeVariables = { id: string; version: number }

/** DELETE with `If-Match`. The screen explains 409s itself; a 412 refetches and toasts globally. */
export function useDeleteEmployee() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, version }: DeleteEmployeeVariables) =>
      api.delete('/employees/{id}', { params: { path: { id }, header: ifMatch(version) } }),
    meta: { silent: true, invalidates: [queryKeys.employees] },
    onSuccess: (_data, { id }) => {
      // The detail page is still mounted until it navigates away: refetching or removing the deleted employee now
      // would flash a not-found or loading state. Refresh the rest, and drop the entry once the page has left.
      setTimeout(() => queryClient.removeQueries({ queryKey: queryKeys.employee(id) }), 0)
      return queryClient.invalidateQueries({
        queryKey: queryKeys.employees,
        predicate: (query) => query.queryKey[1] !== id,
      })
    },
  })
}
