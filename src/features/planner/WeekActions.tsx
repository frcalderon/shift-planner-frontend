import type { WeekPlan } from '../../domain/weekPlan'
import { CloseWeekControl } from './closure/CloseWeekControl'

/** The week-level actions of the planner header. One slot per action, so a new one (publish) is a line here. */
export function WeekActions({ plan }: { plan: WeekPlan }) {
  return (
    <>
      <CloseWeekControl plan={plan} />
    </>
  )
}
