import { useState } from 'react'
import { StoreHoursPanel } from '../components/StoreHoursPanel'
import { WeekGrid } from '../components/WeekGrid'
import { WorkerList } from '../components/WorkerList'
import { StateProvider, useAppState } from '../state/context'

function Content() {
  const { state } = useAppState()
  const [activeWorkerId, setActiveWorkerId] = useState<string | null>(null)

  // If there's no selection or the selected worker no longer exists, fall back to the first available.
  const validSelection = state.workers.some((worker) => worker.id === activeWorkerId)
  const activeId = validSelection ? activeWorkerId : (state.workers[0]?.id ?? null)

  return (
    <div className="space-y-4">
      <div className="grid gap-4 md:grid-cols-2">
        <StoreHoursPanel />
        <WorkerList activeWorkerId={activeId} onSelect={setActiveWorkerId} />
      </div>

      <WeekGrid activeWorkerId={activeId} />
    </div>
  )
}

/** The existing local-state planner. TODO(#13): replace with the API-backed week planner. */
export function LocalPlanner() {
  return (
    <StateProvider>
      <Content />
    </StateProvider>
  )
}
