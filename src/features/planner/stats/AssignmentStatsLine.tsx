import { formatHours } from '../../../domain/hours'
import type { AssignmentStats } from '../../../domain/stats'
import { DifferenceText } from './DifferenceText'

/** "38.50 h / 40.00 h → −1.50 h · 5 days worked · 2 days off" for one assignment, from the local stats. */
export function AssignmentStatsLine({ stats }: { stats: AssignmentStats }) {
  return (
    <p className="text-xs text-slate-600" data-testid="assignment-stats">
      <span>
        {formatHours(stats.planned)} / {formatHours(stats.contracted)}
      </span>{' '}
      → <DifferenceText hours={stats.difference} /> · {stats.daysWorked} {stats.daysWorked === 1 ? 'day' : 'days'} worked
      · {stats.daysOff} {stats.daysOff === 1 ? 'day' : 'days'} off
    </p>
  )
}
