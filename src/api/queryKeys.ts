/**
 * Query key conventions (TanStack Query). Every key starts with the resource name, then its parameters,
 * so `invalidateQueries({ queryKey: queryKeys.stores })` also refreshes everything under `['stores', ...]`.
 * Hooks and mutations (`meta: { invalidates: [...] }`) must build keys only through this module.
 */
export type BalanceMovementFilters = {
  type?: 'MANUAL_ADJUSTMENT' | 'WEEK_CLOSURE'
  page?: number
  size?: number
  [key: string]: unknown
}

export const queryKeys = {
  stores: ['stores'] as const,
  storesPage: (page: number, size: number) => ['stores', 'page', page, size] as const,
  /** Every store (all pages), for selectors. */
  storesAll: ['stores', 'all'] as const,
  store: (storeId: string) => ['stores', storeId] as const,
  defaultHours: (storeId: string) => ['stores', storeId, 'default-hours'] as const,
  effectiveSchedule: (storeId: string, year: number, week: number) =>
    ['stores', storeId, 'schedule', year, week] as const,
  /** Prefix of every effective schedule of a store (all weeks). */
  effectiveSchedules: (storeId: string) => ['stores', storeId, 'schedule'] as const,
  /** Prefix of every week overview of a store (all weeks). */
  weekOverviews: (storeId: string) => ['weeks', storeId] as const,
  weekOverview: (storeId: string, year: number, week: number) => ['weeks', storeId, year, week] as const,
  assignments: (storeId: string, year: number, week: number) => ['assignments', storeId, year, week] as const,
  shifts: (assignmentId: string) => ['shifts', assignmentId] as const,
  /** The shifts named by a 409 SCHEDULE_CONFLICTS_WITH_SHIFTS, resolved one by one (`GET /shifts/{id}`). */
  conflictShifts: (shiftIds: readonly string[]) => ['shifts', 'schedule-conflicts', ...shiftIds] as const,
  /** Mutation key of the planner's shift edits of one week (pending-shift locking, "last edit settled" checks). */
  shiftEdits: (storeId: string, year: number, week: number) => ['shift-edits', storeId, year, week] as const,
  employees: ['employees'] as const,
  /** Every employee (all pages), for pickers. */
  employeesAll: ['employees', 'all'] as const,
  employeesPage: (page: number, size: number) => ['employees', 'page', page, size] as const,
  employee: (employeeId: string) => ['employees', employeeId] as const,
  balanceMovements: (employeeId: string, filters: BalanceMovementFilters = {}) =>
    ['employees', employeeId, 'balance-movements', filters] as const,
  managers: ['managers'] as const,
  /** Stores assigned to one manager (the id is the Keycloak `sub`, used as-is). */
  managerStores: (managerId: string) => ['managers', managerId, 'stores'] as const,
}
