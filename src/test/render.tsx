import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, type RenderOptions, type RenderResult } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { routes } from '../app/routes'
import { ConfirmProvider } from '../ui/confirm'
import { ToastProvider } from '../ui/toast'
import { AuthContext, type AppRole, type AuthContextValue } from '../auth'
import type { ComponentType, ReactElement, ReactNode } from 'react'

/** A provider component that wraps the tree under test. */
export type Wrapper = ComponentType<{ children: ReactNode }>

type Options = Omit<RenderOptions, 'wrapper'> & {
  /** Extra providers, listed outermost first. */
  wrappers?: Wrapper[]
}

type AuthOptions = {
  username?: string
  email?: string
  /** Realm roles in the token (non-app roles are filtered out by `useCurrentUser`). */
  roles?: (AppRole | string)[]
  /** Called by the user menu's Logout button. */
  logout?: () => void
}

/**
 * Provides an authenticated user without Keycloak: a fake access token with the given claims.
 * Pass it through `wrappers` to override the default user (the innermost provider wins).
 */
export function withAuth({
  username = 'admin',
  email = `${username}@example.com`,
  roles = ['ADMIN'],
  logout = () => {},
}: AuthOptions = {}): Wrapper {
  const value: AuthContextValue = {
    tokenParsed: { preferred_username: username, email, aud: 'shift-planner-api', realm_access: { roles } },
    logout,
  }
  return function WithAuth({ children }) {
    return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
  }
}

/** Provides `useConfirm()` (renders the confirmation dialog). */
export const withConfirm: Wrapper = function WithConfirm({ children }) {
  return <ConfirmProvider>{children}</ConfirmProvider>
}

/** Provides the toast notifications (an `aria-live` region renders them). */
export const withToasts: Wrapper = function WithToasts({ children }) {
  return <ToastProvider>{children}</ToastProvider>
}

/**
 * Provides a fresh QueryClient per render (no retries, cache never garbage-collected during the test),
 * so tests never share cached data. Pass your own `client` to inspect or pre-seed the cache.
 */
export function withQuery(client: QueryClient = createTestQueryClient()): Wrapper {
  return function WithQuery({ children }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>
  }
}

export function createTestQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } },
  })
}

/**
 * Composes wrappers so the first one is the outermost.
 *
 * By default the tree is rendered as an authenticated ADMIN (`withAuth()`) with toasts and a fresh query
 * client. Wrappers passed per test go inside these. Pass `withQuery(client)` yourself to share a client
 * (the app-level error handlers of `createQueryClient` are not installed here; use `QueryProvider` for that).
 */
function defaultWrappers(): Wrapper[] {
  return [withAuth(), withToasts, withConfirm, withQuery()]
}

export function composeWrappers(wrappers: Wrapper[]): Wrapper {
  return function Composed({ children }) {
    return wrappers.reduceRight<ReactNode>((tree, Provider) => <Provider>{tree}</Provider>, children)
  }
}

export function renderWithProviders(ui: ReactElement, { wrappers = [], ...options }: Options = {}): RenderResult {
  return render(ui, { ...options, wrapper: composeWrappers([...defaultWrappers(), ...wrappers]) })
}

/** Renders the app routes (shell included) in a memory router starting at `path`. */
export function renderRoute(path: string, options: Options = {}): RenderResult {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  return renderWithProviders(<RouterProvider router={router} />, options)
}
