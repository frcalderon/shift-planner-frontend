import type { WeekPlan } from '../../domain/weekPlan'
import { CloseWeekControl } from './closure/CloseWeekControl'
import { PublishWeekControl } from './publication/PublishWeekControl'

/** The week-level actions of the planner header. One slot per action, so a new one is a line here. */
export function WeekActions({ plan }: { plan: WeekPlan }) {
  return (
    <>
      <PublishWeekControl plan={plan} />
      <CloseWeekControl plan={plan} />
    </>
  )
}
