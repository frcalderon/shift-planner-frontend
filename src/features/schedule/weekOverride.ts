import type { WeekPlan } from '../../domain/weekPlan'

/** How the opening hours of a week came about: the store's default hours, or hours set for this week only. */
export type ScheduleSource = WeekPlan['scheduleSource']

export type ScheduleBadge = { label: string; tone: 'neutral' | 'highlight' }

export function scheduleBadge(source: ScheduleSource): ScheduleBadge {
  return source === 'OVERRIDE'
    ? { label: 'Custom hours (this week)', tone: 'highlight' }
    : { label: 'Default hours', tone: 'neutral' }
}
