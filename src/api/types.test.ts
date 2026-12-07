import { describe, expectTypeOf, it } from 'vitest'
import type {
  AssignmentListItem,
  AssignmentResponse,
  BalanceMovement,
  DayHours,
  Employee,
  EmployeePage,
  ProblemDetail,
  Shift,
  Store,
  StorePage,
  WeekOverview,
  WeeklyHours,
} from './types'

// Compile-time checks of the contract. A regression in the backend spec (renamed or
// retyped fields) fails `npx tsc -b`, which type-checks this file.
describe('API contract types', () => {
  it('Shift uses HH:mm strings and an ISO day number', () => {
    expectTypeOf<Shift['startTime']>().toEqualTypeOf<string>()
    expectTypeOf<Shift['endTime']>().toEqualTypeOf<string>()
    expectTypeOf<Shift['dayOfWeek']>().toEqualTypeOf<number>()
    expectTypeOf<Shift['version']>().toEqualTypeOf<number>()
  })

  it('WeekOverview carries the assignments array with planned hours', () => {
    expectTypeOf<WeekOverview['assignments']>().toBeArray()
    expectTypeOf<WeekOverview['assignments'][number]['shifts']>().toEqualTypeOf<Shift[]>()
    expectTypeOf<WeekOverview['assignments'][number]['plannedHours']>().toEqualTypeOf<number>()
    expectTypeOf<WeekOverview['closed']>().toEqualTypeOf<boolean>()
  })

  it('Store and Employee expose their identifiers and versions', () => {
    expectTypeOf<Store['id']>().toEqualTypeOf<string>()
    expectTypeOf<Employee['id']>().toEqualTypeOf<string>()
    expectTypeOf<Employee['version']>().toEqualTypeOf<number>()
  })

  it('assignments and weekly hours keep their shapes', () => {
    expectTypeOf<AssignmentListItem['employeeName']>().toEqualTypeOf<string>()
    expectTypeOf<AssignmentResponse['contractedHours']>().toEqualTypeOf<number>()
    expectTypeOf<WeeklyHours['days']>().toEqualTypeOf<DayHours[]>()
    expectTypeOf<DayHours['closed']>().toEqualTypeOf<boolean>()
  })

  it('BalanceMovement and page wrappers are typed', () => {
    expectTypeOf<BalanceMovement['id']>().toEqualTypeOf<string>()
    expectTypeOf<StorePage['content']>().toEqualTypeOf<Store[]>()
    expectTypeOf<EmployeePage['content']>().toEqualTypeOf<Employee[]>()
    expectTypeOf<EmployeePage['page']['totalElements']>().toEqualTypeOf<number>()
  })

  it('ProblemDetail follows RFC 9457 fields', () => {
    expectTypeOf<ProblemDetail['status']>().toEqualTypeOf<number | undefined>()
    expectTypeOf<ProblemDetail['title']>().toEqualTypeOf<string | undefined>()
  })
})
