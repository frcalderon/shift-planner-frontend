import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { KeycloakTokenParsed } from 'keycloak-js'
import { AuthContext, type AuthContextValue } from './AuthContext'
import {
  getKeycloak,
  initKeycloak,
  redirectToLogin,
  resetKeycloak,
  startTokenRefresh,
  type KeycloakClient,
} from './keycloak'
import { hasApiAudience, API_AUDIENCE } from './user'

type State =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'authenticated'; client: KeycloakClient; tokenParsed: KeycloakTokenParsed | undefined }

function warnIfMissingAudience(token: KeycloakTokenParsed | undefined) {
  if (import.meta.env.DEV && !hasApiAudience(token)) {
    console.warn(`The access token "aud" claim does not include "${API_AUDIENCE}"; API calls will be rejected.`)
  }
}

/**
 * Logs the user in with Keycloak (`login-required`) before rendering `children`, and keeps the
 * access token fresh while mounted.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState<State>({ status: 'loading' })

  // Init once per Keycloak instance. Under StrictMode the effect runs twice, but `initKeycloak`
  // returns the same promise for the same instance, so `init()` is called a single time.
  useEffect(() => {
    let active = true
    const client = getKeycloak()
    initKeycloak(client).then(
      (authenticated) => {
        if (!active) return
        if (!authenticated) {
          // Not expected with login-required (init redirects instead), but never render unauthenticated.
          void redirectToLogin(client)
          return
        }
        warnIfMissingAudience(client.tokenParsed)
        setState({ status: 'authenticated', client, tokenParsed: client.tokenParsed })
      },
      () => {
        if (active) setState({ status: 'error' })
      },
    )
    return () => {
      active = false
    }
  }, [attempt])

  const client = state.status === 'authenticated' ? state.client : undefined

  // Keeps the token fresh while mounted; refreshed claims re-render the consumers.
  useEffect(() => {
    if (!client) return
    return startTokenRefresh(client, () =>
      setState({ status: 'authenticated', client, tokenParsed: client.tokenParsed }),
    )
  }, [client])

  const logout = useCallback(() => {
    void client?.logout({ redirectUri: `${window.location.origin}/` })
  }, [client])

  const tokenParsed = state.status === 'authenticated' ? state.tokenParsed : undefined
  const value = useMemo<AuthContextValue>(() => ({ tokenParsed, logout }), [tokenParsed, logout])

  if (state.status === 'loading') {
    return (
      <div role="status" className="flex min-h-screen items-center justify-center text-slate-500">
        Signing in…
      </div>
    )
  }

  if (state.status === 'error') {
    return (
      <div role="alert" className="flex min-h-screen flex-col items-center justify-center gap-3 text-slate-700">
        <p>Cannot reach the login server. Check that Keycloak is running.</p>
        <button
          type="button"
          className="rounded bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-700"
          onClick={() => {
            resetKeycloak()
            setState({ status: 'loading' })
            setAttempt((n) => n + 1)
          }}
        >
          Retry
        </button>
      </div>
    )
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
