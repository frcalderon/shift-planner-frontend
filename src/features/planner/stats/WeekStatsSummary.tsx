import { formatHours } from '../../../domain/hours'
import type { WeekStats } from '../../../domain/stats'
import type { PlannerAssignment } from '../../../domain/weekPlan'
import { DifferenceText } from './DifferenceText'

/** Table with the planned vs contracted hours of every assigned employee and the store's weekly totals. */
export function WeekStatsSummary({ assignments, stats }: { assignments: PlannerAssignment[]; stats: WeekStats }) {
  return (
    <section aria-label="Weekly summary" className="overflow-x-auto rounded-lg border border-slate-200 bg-white p-4">
      <table className="w-full text-sm">
        <caption className="mb-2 text-left text-sm font-semibold text-slate-700">Weekly hours summary</caption>
        <thead>
          <tr className="text-left text-xs text-slate-500">
            <th scope="col" className="py-1 pr-3 font-medium">Employee</th>
            <th scope="col" className="px-3 py-1 text-right font-medium">Planned</th>
            <th scope="col" className="px-3 py-1 text-right font-medium">Contracted</th>
            <th scope="col" className="px-3 py-1 text-right font-medium">Difference</th>
            <th scope="col" className="px-3 py-1 text-right font-medium">Days worked</th>
            <th scope="col" className="py-1 pl-3 text-right font-medium">Days off</th>
          </tr>
        </thead>
        <tbody>
          {assignments.map((assignment) => {
            const s = stats.byAssignment[assignment.id]
            return (
              <tr key={assignment.id} className="border-t border-slate-100">
                <th scope="row" className="py-1 pr-3 text-left font-normal">{assignment.employeeName}</th>
                <td className="px-3 py-1 text-right tabular-nums">{formatHours(s.planned)}</td>
                <td className="px-3 py-1 text-right tabular-nums">{formatHours(s.contracted)}</td>
                <td className="px-3 py-1 text-right tabular-nums"><DifferenceText hours={s.difference} /></td>
                <td className="px-3 py-1 text-right tabular-nums">{s.daysWorked}</td>
                <td className="py-1 pl-3 text-right tabular-nums">{s.daysOff}</td>
              </tr>
            )
          })}
        </tbody>
        <tfoot>
          <tr className="border-t border-slate-300 font-semibold">
            <th scope="row" className="py-1 pr-3 text-left">Store total</th>
            <td className="px-3 py-1 text-right tabular-nums">{formatHours(stats.week.planned)}</td>
            <td className="px-3 py-1 text-right tabular-nums">{formatHours(stats.week.contracted)}</td>
            <td className="px-3 py-1 text-right tabular-nums"><DifferenceText hours={stats.week.difference} /></td>
            <td className="px-3 py-1" />
            <td className="py-1 pl-3" />
          </tr>
        </tfoot>
      </table>
    </section>
  )
}
