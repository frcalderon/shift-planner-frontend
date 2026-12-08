import { createContext, useContext } from 'react'
import type { KeycloakTokenParsed } from 'keycloak-js'

export type AuthContextValue = {
  /** Parsed access token of the authenticated user (updated on every refresh). */
  tokenParsed: KeycloakTokenParsed | undefined
  /** RP-initiated logout, returning to the app. */
  logout: () => void
}

export const AuthContext = createContext<AuthContextValue | null>(null)

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext)
  if (!value) {
    throw new Error('useAuth must be used inside <AuthProvider>.')
  }
  return value
}
