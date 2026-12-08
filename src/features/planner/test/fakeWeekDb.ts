import type { DayHours, Store, WeekAssignmentOverview, WeekOverview } from '../../../api/types'
import { OPEN_ALL_WEEK_DAYS, defaultAssignments, makeOverview, makeStore } from './fixtures'

export type FakeWeek = {
  assignments?: WeekAssignmentOverview[]
  days?: DayHours[]
  source?: 'DEFAULT' | 'OVERRIDE'
  closed?: boolean
}

/**
 * In-memory backend state of the planner tests: stores, and the plan of each (store, year, week).
 * Weeks without an entry fall back to `fallback` (open default hours and two assignments by default).
 * Later issues (assignments, shifts) extend it with write handlers.
 */
export class FakeWeekDb {
  stores: Store[]
  private readonly weeks = new Map<string, FakeWeek>()
  /** Every overview request received, as "storeId/year/week". */
  readonly overviewRequests: string[] = []
  fallback: FakeWeek = { assignments: defaultAssignments(), days: OPEN_ALL_WEEK_DAYS }

  constructor(stores: Store[] = [makeStore()]) {
    this.stores = stores
  }

  private key(storeId: string, year: number, week: number) {
    return `${storeId}/${year}/${week}`
  }

  setWeek(storeId: string, year: number, week: number, plan: FakeWeek) {
    this.weeks.set(this.key(storeId, year, week), plan)
  }

  hasStore(storeId: string) {
    return this.stores.some((store) => store.id === storeId)
  }

  overview(storeId: string, year: number, week: number): WeekOverview {
    this.overviewRequests.push(this.key(storeId, year, week))
    const plan = this.weeks.get(this.key(storeId, year, week)) ?? this.fallback
    return makeOverview({
      storeId,
      year,
      week,
      assignments: plan.assignments ?? [],
      schedule: { source: plan.source ?? 'DEFAULT', days: plan.days ?? OPEN_ALL_WEEK_DAYS },
      closed: plan.closed ?? false,
    })
  }
}
