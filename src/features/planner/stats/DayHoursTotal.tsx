import { formatHours } from '../../../domain/hours'
import type { Hours } from '../../../domain/types'

/** Planned store hours of a day, for the column header. */
export function DayHoursTotal({ hours }: { hours: Hours }) {
  return (
    <span className="block font-normal text-slate-700">
      <span className="sr-only">Planned: </span>
      {formatHours(hours)}
    </span>
  )
}
