import { useEffect, useMemo, useState } from 'react'
import { Link, Navigate } from 'react-router'
import { errorMessage } from '../../api/errorMessages'
import { hasStatus, isApiError } from '../../api/errors'
import { StoreForbidden } from '../../app/access'
import { clearLastStoreId, readLastStoreId, saveLastStoreId } from '../../app/lastStore'
import { employeeColor } from '../../domain/employeeColor'
import { currentIsoWeek, isoWeeksEqual, type IsoWeek } from '../../domain/isoWeek'
import { isClosedAllWeek, type WeekPlan } from '../../domain/weekPlan'
import { Button } from '../../ui/Button'
import { EmptyState } from '../../ui/EmptyState'
import { ErrorState } from '../../ui/ErrorState'
import { LoadingState } from '../../ui/LoadingState'
import { WeekScheduleControls } from '../schedule/WeekScheduleControls'
import type { DragPreview } from '../../domain/editIntent'
import { computeWeekStats } from '../../domain/stats'
import { AssignmentList } from './AssignmentList'
import { useAssignmentControls } from './assignments/useAssignmentControls'
import { AssignmentStatsLine } from './stats/AssignmentStatsLine'
import { DayHoursTotal } from './stats/DayHoursTotal'
import { planForStats } from './stats/planForStats'
import { WeekStatsSummary } from './stats/WeekStatsSummary'
import { useWeekParams, weekPath } from './useWeekParams'
import { EditableWeekGrid } from './shifts/EditableWeekGrid'
import { useWeekPlan } from './useWeekPlan'
import { RemovedEmployees } from './publication/RemovedEmployees'
import { WeekActions } from './WeekActions'
import { WeekHeader } from './WeekHeader'

/** Route `/stores/:storeId/weeks/:year/:week`. The URL is the source of truth; an invalid week goes to the current one. */
export function WeekPlannerPage() {
  const { storeId, week } = useWeekParams()
  if (!week) return <Navigate to={weekPath(storeId, currentIsoWeek())} replace />
  return <WeekPlanner storeId={storeId} week={week} />
}

function WeekPlanner({ storeId, week }: { storeId: string; week: IsoWeek }) {
  const plan = useWeekPlan(storeId, week)
  const error = plan.error

  // Remember the store once it is known to exist; forget it when it does not (it was probably deleted).
  const loaded = plan.isSuccess
  const notFound = isStoreNotFound(error)
  useEffect(() => {
    if (loaded) saveLastStoreId(storeId)
    else if (notFound && readLastStoreId() === storeId) clearLastStoreId()
  }, [loaded, notFound, storeId])

  if (notFound) {
    return (
      <EmptyState
        title="Store not found"
        description="It may have been deleted, or the link is wrong."
        action={
          <Link to="/stores" className="text-sm font-medium text-blue-600 underline">
            Back to stores
          </Link>
        }
      />
    )
  }

  // The server refused the week (defensive: the URL is validated before the request). Not when it is already the
  // current week: redirecting to itself would loop, so that falls through to the generic error.
  const current = currentIsoWeek()
  if (isApiError(error) && isInvalidWeek(error) && !isoWeeksEqual(week, current)) {
    return <Navigate to={weekPath(storeId, current)} replace />
  }

  return (
    <div className="space-y-4">
      <WeekHeader
        storeId={storeId}
        week={week}
        extras={plan.isSuccess ? <WeekScheduleControls plan={plan.data} /> : undefined}
        actions={plan.isSuccess ? <WeekActions plan={plan.data} /> : undefined}
      />
      {plan.isPending ? (
        <LoadingState label="Loading week…" />
      ) : hasStatus(error, 403) ? (
        // A manager opening a store that is not assigned to them. The header (store selector) stays usable.
        <StoreForbidden />
      ) : plan.isError ? (
        <ErrorState message={errorMessage(error)} onRetry={() => void plan.refetch()} />
      ) : (
        <WeekContent plan={plan.data} />
      )}
    </div>
  )
}

/** 404, or a 400 that is not about the week (the store id is not even a valid UUID): the store does not exist. */
function isStoreNotFound(error: unknown): boolean {
  return hasStatus(error, 404) || (isApiError(error) && error.status === 400 && !isInvalidWeek(error))
}

function isInvalidWeek(error: { code?: string; errors?: { code: string }[] }): boolean {
  return error.code === 'InvalidIsoWeek' || (error.errors?.some((e) => e.code === 'InvalidIsoWeek') ?? false)
}

/** Assignments are managed here (#15); shifts are edited on the grid through the shifts API (#16). */
export function WeekContent({ plan, onAssignClick }: { plan: WeekPlan; onAssignClick?: () => void }) {
  const [selectedId, setSelectedId] = useState<string | null>(null)

  // Without a valid selection (none yet, or the assignment is gone) fall back to the first assignment.
  const activeId = plan.assignments.some((a) => a.id === selectedId) ? selectedId : (plan.assignments[0]?.id ?? null)

  const lanes = useMemo(
    () =>
      plan.assignments.map((a) => ({ assignmentId: a.id, name: a.employeeName, color: employeeColor(a.employeeId) })),
    [plan.assignments],
  )

  const hasAssignments = plan.assignments.length > 0
  const assignmentControls = useAssignmentControls(plan)
  // #17: derived from the cached plan (optimistic edits show up at once) plus the drag in progress, if any.
  const [preview, setPreview] = useState<DragPreview>(null)
  const stats = useMemo(() => computeWeekStats(planForStats(plan, preview)), [plan, preview])

  return (
    <div className="space-y-4">
      {plan.closed && (
        <p role="status" className="rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Week closed. It can no longer be edited.
        </p>
      )}

      {hasAssignments && (
        <AssignmentList
          assignments={plan.assignments}
          activeAssignmentId={activeId}
          onSelect={setSelectedId}
          headerAction={assignmentControls.headerAction}
          actions={assignmentControls.actions}
          rowExtra={(a) => <AssignmentStatsLine stats={stats.byAssignment[a.id]} />}
        />
      )}
      {assignmentControls.dialogs}
      <RemovedEmployees employees={plan.removedEmployees} />

      {isClosedAllWeek(plan.schedule) ? (
        <EmptyState
          title="The store is closed all week"
          description="No opening hours are configured, so there is nothing to plan. Set the default opening hours to start."
          action={
            <Link to={`/stores/${encodeURIComponent(plan.storeId)}/hours`} className="text-sm font-medium text-blue-600 underline">
              Set opening hours
            </Link>
          }
        />
      ) : !hasAssignments ? (
        <EmptyState
          title="No employees assigned to this week"
          description="Assign employees to start planning their shifts."
          action={
            <Button disabled={plan.closed} onClick={onAssignClick ?? assignmentControls.openAssign}>
              Assign employees
            </Button>
          }
        />
      ) : (
        <>
          <EditableWeekGrid
            plan={plan}
            lanes={lanes}
            activeAssignmentId={activeId}
            onPreviewChange={setPreview}
            dayHeaderExtra={(day) => <DayHoursTotal hours={stats.byDay[day]} />}
          />
          <WeekStatsSummary assignments={plan.assignments} stats={stats} />
        </>
      )}
    </div>
  )
}
