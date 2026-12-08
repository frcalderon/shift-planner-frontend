import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { errorMessage } from '../../api/errorMessages'
import { hasStatus } from '../../api/errors'
import { useCan } from '../../auth'
import { currentIsoWeek } from '../../domain/isoWeek'
import { Button } from '../../ui/Button'
import { useConfirm } from '../../ui/confirm'
import { EmptyState } from '../../ui/EmptyState'
import { ErrorState } from '../../ui/ErrorState'
import { FormError } from '../../ui/FormError'
import { LoadingState } from '../../ui/LoadingState'
import { useToast } from '../../ui/toast'
import { useDeleteStore, useStore } from './api'
import { StoreFormDialog } from './StoreFormDialog'

export function StoreDetailPage() {
  const { storeId = '' } = useParams()
  const store = useStore(storeId)
  const remove = useDeleteStore()
  const confirm = useConfirm()
  const toast = useToast()
  const navigate = useNavigate()
  const canUpdate = useCan('store.update')
  const canDelete = useCan('store.delete')
  const [editing, setEditing] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  if (store.isPending) return <LoadingState label="Loading store…" />
  if (store.isError) {
    // 400 = the id is not even a valid UUID: as missing as a 404.
    if (hasStatus(store.error, 404) || hasStatus(store.error, 400)) {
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
    return <ErrorState message={errorMessage(store.error)} onRetry={() => void store.refetch()} />
  }

  const data = store.data
  const { year, week } = currentIsoWeek()

  const onDelete = async () => {
    setDeleteError(null)
    const confirmed = await confirm({
      title: 'Delete store?',
      message: `"${data.name}" will be permanently deleted. This cannot be undone.`,
      confirmLabel: 'Delete',
      destructive: true,
    })
    if (!confirmed) return
    remove.mutate(
      { id: data.id, version: data.version },
      {
        onSuccess: () => {
          toast.success(`Store "${data.name}" deleted.`)
          // Leave first: the store query is removed afterwards (see `useDeleteStore`), so this page never flashes
          // a loading or not-found state.
          void navigate('/stores', { replace: true })
        },
        // 412 is reported by the global handler (toast + refetch); the rest is explained here (409 included).
        onError: (error) => {
          if (!hasStatus(error, 412)) setDeleteError(errorMessage(error))
        },
      },
    )
  }

  return (
    <section className="space-y-4">
      <Link to="/stores" className="text-sm text-blue-600 underline">
        All stores
      </Link>
      <div className="flex items-start justify-between gap-4">
        <h1 className="text-xl font-semibold text-slate-800">{data.name}</h1>
        <div className="flex gap-2">
          {canUpdate && (
            <Button variant="secondary" onClick={() => setEditing(true)}>
              Edit
            </Button>
          )}
          {canDelete && (
            <Button variant="danger" loading={remove.isPending} onClick={() => void onDelete()}>
              Delete
            </Button>
          )}
        </div>
      </div>

      <FormError message={deleteError} />

      <dl className="rounded border border-slate-200 bg-white p-4 text-sm">
        <dt className="font-medium text-slate-500">Address</dt>
        <dd className="text-slate-900">{data.address || 'No address'}</dd>
      </dl>

      <nav aria-label="Store sections" className="flex gap-4 text-sm font-medium">
        <Link to={`/stores/${data.id}/hours`} className="text-blue-600 underline">
          Default opening hours
        </Link>
        <Link to={`/stores/${data.id}/weeks/${year}/${week}`} className="text-blue-600 underline">
          Planner for this week
        </Link>
      </nav>

      {editing && canUpdate && (
        <StoreFormDialog
          store={data}
          onClose={() => setEditing(false)}
          onSaved={(saved) => {
            toast.success(`Store "${saved.name}" saved.`)
            setEditing(false)
          }}
        />
      )}
    </section>
  )
}
