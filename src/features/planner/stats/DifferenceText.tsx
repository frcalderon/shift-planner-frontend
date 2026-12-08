import { formatSignedHours, roundHours } from '../../../domain/hours'
import type { Hours } from '../../../domain/types'

/**
 * A signed difference: green when above the contract, red when below, neutral when exactly on it.
 * The sign is in the text, not only the colour.
 */
export function DifferenceText({ hours }: { hours: Hours }) {
  const rounded = roundHours(hours)
  const color = rounded < 0 ? 'text-red-700' : rounded > 0 ? 'text-green-700' : 'text-slate-600'
  return <span className={`font-medium ${color}`}>{rounded === 0 ? '±0.00 h' : formatSignedHours(rounded)}</span>
}
