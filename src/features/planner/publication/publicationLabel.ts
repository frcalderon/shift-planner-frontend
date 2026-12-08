import type { WeekPlan } from '../../../domain/weekPlan'
import { publicationState } from '../../../domain/publication'
import { formatMovementDate } from '../../balance/filters'

/** "Not published", "Published by maria on 01/12/2026, 10:15" or the same with " · changes pending". */
export function publicationLabel(
  plan: Pick<WeekPlan, 'published' | 'publishedAt' | 'publishedBy' | 'changedSincePublication'>,
): string {
  const state = publicationState(plan)
  if (state === 'not-published') return 'Not published'
  const by = plan.publishedBy ? ` by ${plan.publishedBy}` : ''
  const on = plan.publishedAt ? ` on ${formatMovementDate(plan.publishedAt)}` : ''
  return state === 'changes-pending' ? `Published${by}${on} · changes pending` : `Published${by}${on}`
}

export function notifiedMessage(count: number): string {
  if (count === 0) return 'No changes, no emails sent'
  return `Week published. ${count} employee${count === 1 ? '' : 's'} notified by email.`
}
