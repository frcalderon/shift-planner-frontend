import { useMemo, useState } from 'react'
import { StoreHoursPanel } from '../components/StoreHoursPanel'
import type { EditIntent } from '../components/gridTypes'
import { WeekGrid } from '../components/WeekGrid'
import { WorkerList } from '../components/WorkerList'
import { StateProvider, useAppState } from '../state/context'

function Content() {
  const { state, dispatch } = useAppState()
  const [activeWorkerId, setActiveWorkerId] = useState<string | null>(null)

  // If there's no selection or the selected worker no longer exists, fall back to the first available.
  const validSelection = state.workers.some((worker) => worker.id === activeWorkerId)
  const activeId = validSelection ? activeWorkerId : (state.workers[0]?.id ?? null)

  const lanes = useMemo(
    () => state.workers.map((worker) => ({ assignmentId: worker.id, name: worker.name, color: worker.color })),
    [state.workers],
  )

  // Adapter between the controlled grid and the local reducer (retired together with it in #19).
  function applyIntent(intent: EditIntent) {
    switch (intent.kind) {
      case 'create':
        dispatch({
          type: 'ADD_SHIFT',
          assignmentId: intent.assignmentId,
          day: intent.day,
          start: intent.range.start,
          end: intent.range.end,
        })
        break
      case 'update': {
        const shift = state.shifts.find((s) => s.id === intent.shiftId)
        if (!shift) break
        const resized = intent.range.end - intent.range.start !== shift.end - shift.start
        dispatch({
          type: resized ? 'RESIZE_SHIFT' : 'MOVE_SHIFT',
          id: intent.shiftId,
          start: intent.range.start,
          end: intent.range.end,
        })
        break
      }
      case 'delete':
        dispatch({ type: 'DELETE_SHIFT', id: intent.shiftId })
        break
    }
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-4 md:grid-cols-2">
        <StoreHoursPanel />
        <WorkerList activeWorkerId={activeId} onSelect={setActiveWorkerId} />
      </div>

      {activeId === null ? (
        <section className="rounded-lg border border-slate-200 bg-white p-4 text-sm text-slate-500">
          Add and select a worker to start painting their schedule.
        </section>
      ) : (
        <WeekGrid
          schedule={state.store}
          shifts={state.shifts}
          lanes={lanes}
          activeAssignmentId={activeId}
          onIntent={applyIntent}
        />
      )}
    </div>
  )
}

/** The existing local-state planner. No longer routed; it is retired in #19. */
export function LocalPlanner() {
  return (
    <StateProvider>
      <Content />
    </StateProvider>
  )
}
