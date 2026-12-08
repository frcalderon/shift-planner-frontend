import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useSyncExternalStore, type ReactNode } from 'react'
import { Link, Outlet, useParams } from 'react-router'
import { hasStatus } from '../api/errors'
import { queryKeys } from '../api/queryKeys'
import { useCan, useHasAccess, UserMenu, type Action } from '../auth'
import { Button } from '../ui/Button'
import { EmptyState } from '../ui/EmptyState'
import { AppShell } from './AppShell'

/** Shown instead of the app to a user whose token has neither the ADMIN nor the MANAGER role. No API calls are made. */
function NoAccessPage() {
  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-[1600px] items-center gap-6 px-4 py-2">
          <span className="text-lg font-semibold text-slate-800">Shift Planner</span>
          <div className="ml-auto">
            <UserMenu />
          </div>
        </div>
      </header>
      <main id="main" tabIndex={-1} className="mx-auto max-w-xl p-4 focus:outline-none">
        <EmptyState
          title="No access"
          description="Your account has no role in Shift Planner. Ask an administrator to grant you access, then sign in again."
        />
      </main>
    </div>
  )
}

/** Layout route: the app shell for users with a role, the "No access" page for the rest. */
export function RoleGate() {
  return useHasAccess() ? <AppShell /> : <NoAccessPage />
}

export function ForbiddenPage({ title, description }: { title: string; description: string }) {
  return (
    <EmptyState
      title={title}
      description={description}
      action={
        <Link to="/stores" className="text-sm font-medium text-blue-600 underline">
          Back to stores
        </Link>
      }
    />
  )
}

/** Route guard for screens only some actions allow (the backend enforces it too). */
export function RequireAction({ action, children }: { action: Action; children: ReactNode }) {
  const allowed = useCan(action)
  return allowed ? (
    children
  ) : (
    <ForbiddenPage title="You don't have access to this page" description="Your role does not allow this section." />
  )
}

export const STORE_FORBIDDEN_TITLE = "You don't have access to this store"
export const STORE_FORBIDDEN_DESCRIPTION = 'It is not assigned to you. Ask an administrator, or pick another store.'

/** 403 page of a store. "Try again" forgets what is cached for the store (its access may have changed) and refetches. */
export function StoreForbidden() {
  const { storeId = '' } = useParams()
  const queryClient = useQueryClient()
  const retry = () => {
    void queryClient.resetQueries({ queryKey: queryKeys.store(storeId) })
    void queryClient.resetQueries({ queryKey: queryKeys.weekOverviews(storeId) })
  }
  return (
    <EmptyState
      title={STORE_FORBIDDEN_TITLE}
      description={STORE_FORBIDDEN_DESCRIPTION}
      action={
        <div className="flex items-center gap-4">
          <Button variant="secondary" onClick={retry}>
            Try again
          </Button>
          <Link to="/stores" className="text-sm font-medium text-blue-600 underline">
            Back to stores
          </Link>
        </div>
      }
    />
  )
}

/**
 * Layout route of the store-scoped screens (detail, hours): when the store query (the one that defines access)
 * failed with 403, a manager opening a store that is not assigned to them gets the access page instead of the
 * screen. Sub-queries (hours, schedule) do not trip it. It only watches the query cache, so it makes no request.
 */
export function StoreAccessGate() {
  const { storeId = '' } = useParams()
  const queryClient = useQueryClient()
  const forbidden = useSyncExternalStore(
    (notify) => queryClient.getQueryCache().subscribe(notify),
    () => hasStatus(queryClient.getQueryCache().find({ queryKey: queryKeys.store(storeId), exact: true })?.state.error, 403),
  )
  // Leaving a store drops its cached 403, so coming back (after an administrator assigned it) asks again.
  useEffect(
    () => () => {
      const query = queryClient.getQueryCache().find({ queryKey: queryKeys.store(storeId), exact: true })
      if (hasStatus(query?.state.error, 403)) queryClient.removeQueries({ queryKey: queryKeys.store(storeId), exact: true })
    },
    [queryClient, storeId],
  )
  return forbidden ? <StoreForbidden /> : <Outlet />
}

export function ManagersPage() {
  return (
    <RequireAction action="managers.manage">
      <section className="space-y-2">
        <h1 className="text-xl font-semibold text-slate-800">Managers</h1>
        <p className="text-slate-600">Manager store assignments will be available here soon.</p>
      </section>
    </RequireAction>
  )
}
