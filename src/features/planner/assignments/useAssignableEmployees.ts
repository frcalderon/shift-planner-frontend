import { useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'
import { api } from '../../../api/client'
import { fetchAllPages } from '../../../api/paging'
import { queryKeys } from '../../../api/queryKeys'
import { filterAssignable } from './picker'

/**
 * Employees available for a week: pages through `GET /employees?size=100` until the last page (the API has no
 * search), then filters on the client, excluding the ones already assigned. Refetched every time the picker opens.
 */
export function useAssignableEmployees(assignedEmployeeIds: readonly string[], query: string) {
  const employees = useQuery({
    queryKey: queryKeys.employeesAll,
    queryFn: () => fetchAllPages((page) => api.get('/employees', { params: { query: page } })),
    staleTime: 0,
    meta: { silent: true },
  })
  const assignedKey = assignedEmployeeIds.join(',')
  const available = useMemo(
    () => filterAssignable(employees.data ?? [], assignedKey ? assignedKey.split(',') : [], query),
    [employees.data, assignedKey, query],
  )
  return { available, isPending: employees.isPending, isError: employees.isError, refetch: employees.refetch }
}
