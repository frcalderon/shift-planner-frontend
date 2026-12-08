import type { components } from './schema'

// Friendly names for the schemas generated from api/shift-planner-api.yaml.
// Import from here instead of `./schema`; regenerate with `npm run api:types`.
type Schemas = components['schemas']

export type Store = Schemas['StoreResponse']
export type StoreRequest = Schemas['StoreRequest']
export type StorePage = Schemas['StorePage']

export type Employee = Schemas['EmployeeResponse']
export type EmployeeRequest = Schemas['EmployeeRequest']
export type EmployeePage = Schemas['EmployeePage']

export type WeeklyHours = Schemas['WeeklyHours']
export type DayHours = Schemas['DayHours']
export type WeekSchedule = Schemas['WeekScheduleResponse']
export type EffectiveSchedule = Schemas['EffectiveScheduleResponse']

export type AssignmentResponse = Schemas['AssignmentResponse']
export type AssignmentRequest = Schemas['AssignmentRequest']
export type AssignmentUpdateRequest = Schemas['AssignmentUpdateRequest']
export type AssignmentListItem = Schemas['AssignmentListItem']
export type AssignmentList = Schemas['AssignmentList']

export type Shift = Schemas['ShiftResponse']
export type ShiftCreateRequest = Schemas['ShiftCreateRequest']
export type ShiftUpdateRequest = Schemas['ShiftUpdateRequest']
export type ShiftList = Schemas['ShiftList']

export type WeekOverview = Schemas['WeekOverviewResponse']
export type WeekAssignmentOverview = Schemas['WeekAssignmentOverview']
export type WeekTotals = Schemas['WeekTotals']
export type WeekClosure = Schemas['WeekClosureResponse']
export type WeekPublication = Schemas['WeekPublicationResponse']
export type RemovedEmployee = Schemas['RemovedEmployee']

export type Manager = Schemas['ManagerResponse']
export type ManagerStoresRequest = Schemas['ManagerStoresRequest']
export type ManagerStores = Schemas['ManagerStoresResponse']

export type BalanceMovement = Schemas['BalanceMovementResponse']
export type BalanceMovementPage = Schemas['BalanceMovementPage']
export type BalanceMovementType = BalanceMovement['type']
export type CreateBalanceAdjustmentRequest = Schemas['CreateBalanceAdjustmentRequest']
export type BalanceAdjustment = Schemas['BalanceAdjustmentResponse']

export type PageMetadata = Schemas['PageMetadata']

export type ProblemDetail = Schemas['ProblemDetail']
export type ValidationProblemDetail = Schemas['ValidationProblemDetail']
export type BusinessProblemDetail = Schemas['BusinessProblemDetail']
/** 403 body: a plain problem with no `code`. */
export type ForbiddenProblem = ProblemDetail
export type FieldError = Schemas['FieldError']
