import type { DragPreview } from '../../../domain/editIntent'
import { applyPreview } from '../../../domain/editPlan'
import type { WeekPlan } from '../../../domain/weekPlan'

/**
 * What the stats are computed from: the cached plan, or, while a drag is in progress, the plan as it would look
 * if the preview were dropped now (merges included). A preview `planEdit` would reject (the grid paints it red) or
 * that changes nothing leaves the cached shifts untouched; no preview means the cached plan.
 */
export function planForStats(
  plan: Pick<WeekPlan, 'assignments' | 'shifts' | 'schedule' | 'closed'>,
  preview: DragPreview,
): Pick<WeekPlan, 'assignments' | 'shifts'> {
  if (!preview) return plan
  return { assignments: plan.assignments, shifts: applyPreview(plan, preview) }
}
