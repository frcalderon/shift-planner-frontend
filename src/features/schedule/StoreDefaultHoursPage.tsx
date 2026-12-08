import { useEffect, useState } from 'react'
import { Link, useBlocker, useParams } from 'react-router'
import { errorMessage } from '../../api/errorMessages'
import { hasStatus } from '../../api/errors'
import { useServerFieldErrors } from '../../api/formErrors'
import { Button } from '../../ui/Button'
import { useConfirm } from '../../ui/confirm'
import { EmptyState } from '../../ui/EmptyState'
import { ErrorState } from '../../ui/ErrorState'
import { FormError } from '../../ui/FormError'
import { LoadingState } from '../../ui/LoadingState'
import { useToast } from '../../ui/toast'
import { useStore } from '../stores/api'
import { useDefaultHours, useSaveDefaultHours } from './api'
import { ScheduleConflictsDialog } from './ScheduleConflictsDialog'
import { conflictShiftIds } from './scheduleConflicts'
import { WeeklyHoursEditor } from './WeeklyHoursEditor'
import {
  hasErrors,
  isAllClosed,
  toWeeklyHours,
  unplacedServerErrors,
  validateWeeklyHours,
  weeklyHoursEqual,
  type WeeklyHoursDraft,
} from './weeklyHours'

/** Edits the default weekly opening hours of a store (`/stores/:storeId/hours`). */
export function StoreDefaultHoursPage() {
  const { storeId = '' } = useParams()
  const store = useStore(storeId)
  const hours = useDefaultHours(storeId)
  const save = useSaveDefaultHours(storeId)
  const confirm = useConfirm()
  const toast = useToast()
  const server = useServerFieldErrors()
  const [draft, setDraft] = useState<WeeklyHoursDraft | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [conflicts, setConflicts] = useState<string[] | null>(null)

  const saved = hours.data
  const current = draft ?? saved
  const dirty = !!draft && !!saved && !weeklyHoursEqual(draft, saved)
  const guard = dirty && !save.isPending

  const blocker = useBlocker(guard)
  useEffect(() => {
    if (blocker.state !== 'blocked') return
    void confirm({
      title: 'Discard changes?',
      message: 'You have unsaved opening hours. If you leave now they will be lost.',
      confirmLabel: 'Discard',
      destructive: true,
    }).then((discard) => (discard ? blocker.proceed() : blocker.reset()))
  }, [blocker, confirm])

  useEffect(() => {
    if (!guard) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [guard])

  const notFound = (error: unknown) => hasStatus(error, 404) || hasStatus(error, 400)
  if (store.isPending || hours.isPending) return <LoadingState label="Loading opening hours…" />
  if (store.isError || hours.isError) {
    const error = store.error ?? hours.error
    if (notFound(error)) {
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
    return (
      <ErrorState
        message={errorMessage(error)}
        onRetry={() => {
          if (store.isError) void store.refetch()
          if (hours.isError) void hours.refetch()
        }}
      />
    )
  }

  const value = current ?? hours.data
  const valid = !hasErrors(validateWeeklyHours(value))
  const otherServerErrors = unplacedServerErrors(server.errors)

  const onSave = () => {
    const request = toWeeklyHours(value)
    setFormError(null)
    server.clear()
    if (!request) return
    save.mutate(request, {
      onSuccess: () => {
        setDraft(null)
        toast.success('Opening hours saved.')
      },
      onError: (error) => {
        // Not saved: the editor keeps the user's values; the dialog lists the shifts that would fall outside them.
        const shiftIds = conflictShiftIds(error)
        if (shiftIds) return setConflicts(shiftIds)
        if (!server.apply(error)) setFormError(errorMessage(error))
      },
    })
  }

  const onReset = () => {
    setDraft(null)
    setFormError(null)
    server.clear()
  }

  return (
    <section className="space-y-4">
      <Link to={`/stores/${storeId}`} className="text-sm text-blue-600 underline">
        Back to {store.data.name}
      </Link>
      <div>
        <h1 className="text-xl font-semibold text-slate-800">Default opening hours</h1>
        <p className="text-sm text-slate-600">{store.data.name}: the weekly hours every week starts from.</p>
      </div>

      {isAllClosed(saved ?? value) && (
        <p role="status" className="rounded border border-blue-200 bg-blue-50 px-3 py-2 text-sm text-blue-900">
          No opening hours are set, so this store counts as closed all week and no shifts can be planned. Open the days
          below and save.
        </p>
      )}

      <FormError message={formError ?? (otherServerErrors.length > 0 ? otherServerErrors.join(' ') : null)} />

      <WeeklyHoursEditor
        value={value}
        onChange={setDraft}
        serverErrors={server.errors}
        onEditField={server.clear}
        disabled={save.isPending}
      />

      <div className="flex gap-2">
        <Button loading={save.isPending} disabled={!dirty || !valid} onClick={onSave}>
          Save
        </Button>
        <Button variant="secondary" disabled={!dirty || save.isPending} onClick={onReset}>
          Reset
        </Button>
      </div>
      {conflicts && <ScheduleConflictsDialog storeId={storeId} shiftIds={conflicts} onClose={() => setConflicts(null)} />}
    </section>
  )
}
