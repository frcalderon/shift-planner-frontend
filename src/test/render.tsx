import { render, type RenderOptions, type RenderResult } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { routes } from '../app/routes'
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

/**
 * Composes wrappers so the first one is the outermost.
 *
 * By default the tree is rendered as an authenticated ADMIN (`withAuth()`). The query client
 * wrapper (#8) does not exist yet; add it here when it lands (or pass it per test through `wrappers`).
 */
const defaultWrappers: Wrapper[] = [withAuth()]

export function composeWrappers(wrappers: Wrapper[]): Wrapper {
  return function Composed({ children }) {
    return wrappers.reduceRight<ReactNode>((tree, Provider) => <Provider>{tree}</Provider>, children)
  }
}

export function renderWithProviders(ui: ReactElement, { wrappers = [], ...options }: Options = {}): RenderResult {
  return render(ui, { ...options, wrapper: composeWrappers([...defaultWrappers, ...wrappers]) })
}

/** Renders the app routes (shell included) in a memory router starting at `path`. */
export function renderRoute(path: string, options: Options = {}): RenderResult {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  return renderWithProviders(<RouterProvider router={router} />, options)
}
