import { formatSignedHours } from '../../../domain/hours'
import type { Hours } from '../../../domain/types'

/** A signed difference: green when it reaches the contract, red when it falls short. The sign is in the text, not only the colour. */
export function DifferenceText({ hours }: { hours: Hours }) {
  const text = formatSignedHours(hours)
  const short = text.startsWith('−')
  return <span className={short ? 'font-medium text-red-700' : 'font-medium text-green-700'}>{text}</span>
}
