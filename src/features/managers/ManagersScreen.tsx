import { useState } from 'react'
import type { Manager, Store } from '../../api/types'
import { Button } from '../../ui/Button'
import { EmptyState } from '../../ui/EmptyState'
import { ErrorState } from '../../ui/ErrorState'
import { LoadingState } from '../../ui/LoadingState'
import { useAssignableStores, useManagers, useManagerStores } from './api'
import { ManagerStoresDialog } from './ManagerStoresDialog'
import { managersErrorMessage } from './messages'
import { managerDisplayName } from './selection'

/** ADMIN-only screen (guarded by the route): the managers and the stores each one is assigned to. */
export function ManagersScreen() {
  const managers = useManagers()
  // One request for all store names; each row asks for its own assignment (a handful of managers, so bounded).
  const stores = useAssignableStores()
  const [editing, setEditing] = useState<Manager | null>(null)

  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold text-slate-800">Managers</h1>
      {stores.isError && (
        <p role="status" className="text-sm text-amber-800">
          Couldn't load store names.{' '}
          <button type="button" className="underline" onClick={() => void stores.refetch()}>
            Retry
          </button>
        </p>
      )}

      {managers.isPending ? (
        <LoadingState label="Loading managers…" />
      ) : managers.isError ? (
        <ErrorState message={managersErrorMessage(managers.error)} onRetry={() => void managers.refetch()} />
      ) : managers.data.length === 0 ? (
        <EmptyState title="No managers" description="There are no users with the MANAGER role yet. Create them in Keycloak." />
      ) : (
        <ul className="divide-y divide-slate-200 rounded border border-slate-200 bg-white">
          {managers.data.map((manager) => (
            <ManagerRow key={manager.id} manager={manager} stores={stores.data} onEdit={() => setEditing(manager)} />
          ))}
        </ul>
      )}

      {editing && <ManagerStoresDialog manager={editing} onClose={() => setEditing(null)} />}
    </section>
  )
}

function ManagerRow({ manager, stores, onEdit }: { manager: Manager; stores: Store[] | undefined; onEdit: () => void }) {
  const assigned = useManagerStores(manager.id)
  const name = managerDisplayName(manager)
  const details = [manager.username !== name ? manager.username : null, manager.email].filter(Boolean).join(' · ')

  return (
    <li className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
      <div className="min-w-0">
        <p className="font-medium text-slate-900">{name}</p>
        {details && <p className="text-sm text-slate-600">{details}</p>}
        <p className="text-sm text-slate-600" data-testid={`stores-${manager.username}`}>
          {assigned.isPending ? (
            'Loading stores…'
          ) : assigned.isError ? (
            <span>
              Could not load the stores.{' '}
              <button type="button" className="underline" onClick={() => void assigned.refetch()}>
                Retry
              </button>
            </span>
          ) : (
            summary(assigned.data.storeIds, stores)
          )}
        </p>
      </div>
      <Button variant="secondary" onClick={onEdit} aria-label={`Edit stores of ${name}`}>
        Edit stores
      </Button>
    </li>
  )
}

function summary(storeIds: string[], stores: Store[] | undefined): string {
  if (storeIds.length === 0) return 'No stores assigned'
  const count = `${storeIds.length} ${storeIds.length === 1 ? 'store' : 'stores'}`
  if (!stores) return count
  const names = new Map(stores.map((store) => [store.id, store.name]))
  return `${count}: ${storeIds.map((id) => names.get(id) ?? 'Unknown store').join(', ')}`
}
