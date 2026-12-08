import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { errorMessage } from '../../api/errorMessages'
import { useCan } from '../../auth'
import { Button } from '../../ui/Button'
import { EmptyState } from '../../ui/EmptyState'
import { ErrorState } from '../../ui/ErrorState'
import { LoadingState } from '../../ui/LoadingState'
import { Pagination } from '../../ui/Pagination'
import { useToast } from '../../ui/toast'
import { useStores } from './api'
import { StoreFormDialog } from './StoreFormDialog'

/** The URL carries the page 1-based (`/stores?page=2`) so it survives navigating to a store and back. */
function pageFromParams(params: URLSearchParams): number {
  const value = Number(params.get('page'))
  return Number.isInteger(value) && value >= 1 ? value - 1 : 0
}

export function StoresPage() {
  const [params, setParams] = useSearchParams()
  const page = pageFromParams(params)
  const stores = useStores(page)
  const canCreate = useCan('store.create')
  const [creating, setCreating] = useState(false)
  const navigate = useNavigate()
  const toast = useToast()

  const goToPage = (next: number) => setParams(next > 0 ? { page: String(next + 1) } : {})
  const totalPages = stores.data?.page.totalPages ?? 0

  // After deleting the last item of the last page the requested page no longer exists: go back to the last one.
  useEffect(() => {
    if (stores.data && stores.data.content.length === 0 && page > 0) {
      setParams(totalPages > 1 ? { page: String(totalPages) } : {}, { replace: true })
    }
  }, [stores.data, page, totalPages, setParams])

  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold text-slate-800">Stores</h1>
        {canCreate && <Button onClick={() => setCreating(true)}>New store</Button>}
      </div>

      {stores.isPending ? (
        <LoadingState label="Loading stores…" />
      ) : stores.isError ? (
        <ErrorState message={errorMessage(stores.error)} onRetry={() => void stores.refetch()} />
      ) : stores.data.content.length === 0 ? (
        canCreate ? (
          <EmptyState
            title="No stores yet"
            description="Create the first store to start planning shifts."
            action={<Button onClick={() => setCreating(true)}>Create a store</Button>}
          />
        ) : (
          <EmptyState title="No stores assigned" description="You have no stores assigned yet. Ask an administrator." />
        )
      ) : (
        <>
          <ul className="divide-y divide-slate-200 rounded border border-slate-200 bg-white">
            {stores.data.content.map((store) => (
              <li key={store.id}>
                <Link to={`/stores/${store.id}`} className="block px-4 py-3 hover:bg-slate-50">
                  <span className="font-medium text-slate-900">{store.name}</span>
                  {store.address && <span className="block text-sm text-slate-600">{store.address}</span>}
                </Link>
              </li>
            ))}
          </ul>
          <Pagination page={page} totalPages={totalPages} onPageChange={goToPage} disabled={stores.isPlaceholderData} />
        </>
      )}

      {creating && (
        <StoreFormDialog
          onClose={() => setCreating(false)}
          onSaved={(store) => {
            toast.success(`Store "${store.name}" created.`)
            setCreating(false)
            void navigate(`/stores/${store.id}`)
          }}
        />
      )}
    </section>
  )
}
