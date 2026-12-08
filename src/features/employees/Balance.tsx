import { formatSignedHours, roundHours } from '../../domain/hours'

/**
 * Signed balance with a color AND an explicit sign/text, so the meaning never relies on color alone:
 * positive (+, green) = the company owes hours to the employee; negative (−, red) = the employee owes hours.
 */
export function Balance({ hours }: { hours: number }) {
  const rounded = roundHours(hours)
  const tone = rounded > 0 ? 'text-green-700' : rounded < 0 ? 'text-red-700' : 'text-slate-700'
  return <span className={`font-medium tabular-nums ${tone}`}>{formatSignedHours(hours)}</span>
}
