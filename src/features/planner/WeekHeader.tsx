import type { ReactNode } from 'react'
import { useNavigate } from 'react-router'
import { currentIsoWeek, formatWeekLabel, isoWeeksEqual, nextIsoWeek, prevIsoWeek, type IsoWeek } from '../../domain/isoWeek'
import { Button } from '../../ui/Button'
import { useAllStores } from './useWeekPlan'
import { weekPath } from './useWeekParams'

type Props = {
  storeId: string
  week: IsoWeek
  /** Room next to the week controls (the schedule badge of #14). */
  extras?: ReactNode
  /** Week-level actions (close week now; publish week next), rendered after the extras. */
  actions?: ReactNode
}

/** Store selector, ISO week label with its dates, and previous / next / current week. The URL is the only state. */
export function WeekHeader({ storeId, week, extras, actions }: Props) {
  const navigate = useNavigate()
  const stores = useAllStores()
  const previous = prevIsoWeek(week)
  const next = nextIsoWeek(week)
  const today = currentIsoWeek()

  const options = stores.data ?? []
  const known = options.some((store) => store.id === storeId)

  return (
    <header className="flex flex-wrap items-center gap-3">
      <label className="flex items-center gap-2 text-sm text-slate-600">
        <span>Store</span>
        <select
          value={storeId}
          onChange={(event) => void navigate(weekPath(event.target.value, week))}
          className="rounded border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-800"
        >
          {!known && <option value={storeId}>{stores.isPending ? 'Loading…' : 'Unknown store'}</option>}
          {options.map((store) => (
            <option key={store.id} value={store.id}>
              {store.name}
            </option>
          ))}
        </select>
      </label>

      <div className="flex items-center gap-1" role="group" aria-label="Week navigation">
        <Button
          variant="secondary"
          aria-label="Previous week"
          disabled={!previous}
          onClick={() => previous && void navigate(weekPath(storeId, previous))}
        >
          ‹
        </Button>
        <Button variant="secondary" disabled={isoWeeksEqual(week, today)} onClick={() => void navigate(weekPath(storeId, today))}>
          Current week
        </Button>
        <Button
          variant="secondary"
          aria-label="Next week"
          disabled={!next}
          onClick={() => next && void navigate(weekPath(storeId, next))}
        >
          ›
        </Button>
      </div>

      <h1 className="text-xl font-semibold text-slate-800">{formatWeekLabel(week)}</h1>
      {(extras || actions) && (
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {extras}
          {actions}
        </div>
      )}
    </header>
  )
}
