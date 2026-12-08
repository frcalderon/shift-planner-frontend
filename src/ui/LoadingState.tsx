import { Spinner } from './Spinner'

/** Block placeholder shown while a screen loads its data. */
export function LoadingState({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-12 text-slate-600">
      <Spinner label={label} className="size-5" />
      <span aria-hidden="true">{label}</span>
    </div>
  )
}
