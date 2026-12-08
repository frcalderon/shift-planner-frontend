import { useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { isApiError } from '../../api/errors'
import { queryKeys } from '../../api/queryKeys'
import type { Manager, Store } from '../../api/types'
import { Button } from '../../ui/Button'
import { ErrorState } from '../../ui/ErrorState'
import { FormError } from '../../ui/FormError'
import { LoadingState } from '../../ui/LoadingState'
import { Modal } from '../../ui/Modal'
import { TextField } from '../../ui/TextField'
import { useToast } from '../../ui/toast'
import { useAssignableStores, useManagerStores, useReplaceManagerStores } from './api'
import { managersErrorMessage } from './messages'
import { filterStores, hasChanges, idsToSave, managerDisplayName, toggleId } from './selection'

type Props = { manager: Manager; onClose: () => void }

/** "Edit stores" dialog: loads every store and the manager's current assignment, then shows the checkbox editor. */
export function ManagerStoresDialog({ manager, onClose }: Props) {
  const stores = useAssignableStores()
  const assigned = useManagerStores(manager.id)
  const name = managerDisplayName(manager)
  const failed = stores.isError ? stores : assigned.isError ? assigned : null

  return (
    <Modal title={`Stores of ${name}`} onClose={onClose}>
      {failed ? (
        <div className="space-y-4">
          <ErrorState message={managersErrorMessage(failed.error)} onRetry={() => void failed.refetch()} />
          <div className="flex justify-end">
            <Button variant="secondary" onClick={onClose}>
              Close
            </Button>
          </div>
        </div>
      ) : !stores.data || !assigned.data ? (
        <LoadingState label="Loading stores…" />
      ) : (
        <StoresEditor manager={manager} stores={stores.data} original={assigned.data.storeIds} onClose={onClose} />
      )}
    </Modal>
  )
}

type EditorProps = { manager: Manager; stores: Store[]; original: string[]; onClose: () => void }

function StoresEditor({ manager, stores, original, onClose }: EditorProps) {
  const [selected, setSelected] = useState<string[]>(original)
  const [query, setQuery] = useState('')
  const [formError, setFormError] = useState<string | null>(null)
  const [retryable, setRetryable] = useState(false)
  const replace = useReplaceManagerStores()
  const queryClient = useQueryClient()
  const toast = useToast()
  const visible = filterStores(stores, query)
  const saving = replace.isPending
  const known = new Set(stores.map((store) => store.id))
  const selectedCount = selected.filter((id) => known.has(id)).length

  const save = () => {
    setFormError(null)
    setRetryable(false)
    replace.mutate(
      { managerId: manager.id, storeIds: idsToSave(selected, stores) },
      {
        onSuccess: () => {
          toast.success(`Stores of ${managerDisplayName(manager)} updated.`)
          onClose()
        },
        onError: (error) => {
          if (isApiError(error) && error.status === 404) {
            // Not a MANAGER any more, or some stores are gone: show what the server says and reload what we know.
            setFormError(error.detail?.trim() || managersErrorMessage(error))
            void queryClient.invalidateQueries({ queryKey: queryKeys.managerStores(manager.id) })
            void queryClient.invalidateQueries({ queryKey: queryKeys.storesAll })
            return
          }
          setFormError(managersErrorMessage(error))
          setRetryable(isApiError(error) && error.status === 503)
        },
      },
    )
  }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    save()
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <FormError message={formError} />
      <TextField
        label="Search stores"
        type="search"
        autoComplete="off"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      {stores.length === 0 ? (
        <p className="text-sm text-slate-600">There are no stores yet.</p>
      ) : (
        <fieldset className="space-y-1">
          <legend className="text-sm font-medium text-slate-700">Stores ({selectedCount} selected)</legend>
          {visible.length === 0 ? (
            <p className="text-sm text-slate-600">No stores match your search.</p>
          ) : (
            <ul className="max-h-64 divide-y divide-slate-100 overflow-y-auto rounded border border-slate-200">
              {visible.map((store) => (
                <li key={store.id}>
                  <label className="flex cursor-pointer items-start gap-2 px-3 py-2 text-sm hover:bg-slate-50">
                    <input
                      type="checkbox"
                      className="mt-0.5"
                      checked={selected.includes(store.id)}
                      onChange={() => setSelected((current) => toggleId(current, store.id))}
                    />
                    <span>
                      <span className="text-slate-900">{store.name}</span>
                      {store.address && <span className="block text-xs text-slate-500">{store.address}</span>}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          )}
        </fieldset>
      )}
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose} disabled={saving}>
          Cancel
        </Button>
        {retryable && (
          <Button variant="secondary" onClick={save} disabled={saving}>
            Retry
          </Button>
        )}
        <Button type="submit" loading={saving} disabled={!hasChanges(original, idsToSave(selected, stores))}>
          Save
        </Button>
      </div>
    </form>
  )
}
