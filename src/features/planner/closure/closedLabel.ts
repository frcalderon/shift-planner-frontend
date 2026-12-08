import type { WeekPlan } from '../../../domain/weekPlan'
import { formatMovementDate } from '../../balance/filters'

export const NOT_ENDED_HINT = 'You can close this week after Sunday'

/** "Closed by admin on 22/10/2026, 11:15" (the author and the date are left out when the server did not say). */
export function closedLabel(plan: Pick<WeekPlan, 'closedAt' | 'closedBy'>): string {
  const by = plan.closedBy ? ` by ${plan.closedBy}` : ''
  const on = plan.closedAt ? ` on ${formatMovementDate(plan.closedAt)}` : ''
  return `Closed${by}${on}`
}
