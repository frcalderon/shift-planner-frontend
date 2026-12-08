import { mondayOf, sundayOf, toIsoDate } from '../../../domain/isoWeek'
import type { DayHours, Shift, Store, WeekAssignmentOverview, WeekOverview } from '../../../api/types'

/** Wire fixtures of the week planner (the shape of the OpenAPI week overview example). */

export const OPEN_ALL_WEEK_DAYS: DayHours[] = [
  { dayOfWeek: 1, closed: false, opensAt: '09:00', closesAt: '21:00' },
  { dayOfWeek: 2, closed: false, opensAt: '09:00', closesAt: '21:00' },
  { dayOfWeek: 3, closed: false, opensAt: '09:00', closesAt: '21:00' },
  { dayOfWeek: 4, closed: false, opensAt: '09:00', closesAt: '21:00' },
  { dayOfWeek: 5, closed: false, opensAt: '09:00', closesAt: '21:00' },
  { dayOfWeek: 6, closed: false, opensAt: '10:00', closesAt: '14:30' },
  { dayOfWeek: 7, closed: true, opensAt: null, closesAt: null },
]

export const CLOSED_ALL_WEEK_DAYS: DayHours[] = OPEN_ALL_WEEK_DAYS.map((day) => ({
  dayOfWeek: day.dayOfWeek,
  closed: true,
  opensAt: null,
  closesAt: null,
}))

const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3))

export function makeStore(overrides: Partial<Store> = {}): Store {
  return {
    id: 's1',
    name: 'Downtown',
    address: null,
    version: 0,
    createdAt: '2026-01-01T00:00:00Z',
    createdBy: 'system',
    updatedAt: '2026-01-01T00:00:00Z',
    updatedBy: 'system',
    ...overrides,
  }
}

export function makeShift(overrides: Partial<Shift> & Pick<Shift, 'id' | 'assignmentId'>): Shift {
  return {
    dayOfWeek: 1,
    startTime: '09:00',
    endTime: '13:00',
    version: 0,
    createdAt: '2026-01-01T00:00:00Z',
    createdBy: 'system',
    updatedAt: '2026-01-01T00:00:00Z',
    updatedBy: 'system',
    ...overrides,
  }
}

/** An assignment whose planned hours and day counts are derived from its shifts. */
export function makeAssignment(
  overrides: Partial<WeekAssignmentOverview> & Pick<WeekAssignmentOverview, 'id' | 'employeeId' | 'employeeName'>,
): WeekAssignmentOverview {
  const shifts = overrides.shifts ?? []
  const planned = shifts.reduce((sum, s) => sum + (minutes(s.endTime) - minutes(s.startTime)) / 60, 0)
  const contractedHours = overrides.contractedHours ?? 40
  const daysWorked = new Set(shifts.map((s) => s.dayOfWeek)).size
  return {
    contractedHours,
    plannedHours: planned,
    difference: planned - contractedHours,
    daysWorked,
    daysOff: 7 - daysWorked,
    version: 0,
    changedSincePublication: false,
    shifts,
    ...overrides,
  }
}

export const ANA = 'a1'
export const BEN = 'a2'

export function defaultAssignments(): WeekAssignmentOverview[] {
  return [
    makeAssignment({
      id: ANA,
      employeeId: 'e1',
      employeeName: 'Ana Lopez',
      shifts: [
        makeShift({ id: 'sh1', assignmentId: ANA, dayOfWeek: 1, startTime: '09:00', endTime: '13:00' }),
        makeShift({ id: 'sh2', assignmentId: ANA, dayOfWeek: 1, startTime: '15:00', endTime: '19:00' }),
      ],
    }),
    makeAssignment({
      id: BEN,
      employeeId: 'e2',
      employeeName: 'Ben Ortiz',
      shifts: [makeShift({ id: 'sh3', assignmentId: BEN, dayOfWeek: 2, startTime: '10:00', endTime: '14:00' })],
    }),
  ]
}

/** A week overview. Dates follow `year`/`week`; totals follow the assignments. */
export function makeOverview(
  overrides: Partial<Omit<WeekOverview, 'schedule'>> & { schedule?: Partial<WeekOverview['schedule']> } = {},
): WeekOverview {
  const year = overrides.year ?? 2026
  const week = overrides.week ?? 50
  const assignments = overrides.assignments ?? defaultAssignments()
  const { schedule, ...rest } = overrides
  const planned = assignments.reduce((sum, a) => sum + a.plannedHours, 0)
  const contracted = assignments.reduce((sum, a) => sum + a.contractedHours, 0)
  return {
    storeId: 's1',
    year,
    week,
    startDate: toIsoDate(mondayOf({ year, week })),
    endDate: toIsoDate(sundayOf({ year, week })),
    schedule: { year, week, source: 'DEFAULT', days: OPEN_ALL_WEEK_DAYS, ...schedule },
    assignments,
    totals: {
      days: [1, 2, 3, 4, 5, 6, 7].map((dayOfWeek) => ({
        dayOfWeek,
        plannedHours: assignments
          .flatMap((a) => a.shifts)
          .filter((s) => s.dayOfWeek === dayOfWeek)
          .reduce((sum, s) => sum + (minutes(s.endTime) - minutes(s.startTime)) / 60, 0),
      })),
      plannedHours: planned,
      contractedHours: contracted,
      difference: planned - contracted,
    },
    closed: false,
    closedAt: null,
    closedBy: null,
    published: false,
    publishedAt: null,
    publishedBy: null,
    changedSincePublication: false,
    removedEmployees: [],
    ...rest,
  }
}
