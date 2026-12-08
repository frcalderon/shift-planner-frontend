import type { KeycloakTokenParsed } from 'keycloak-js'

export const APP_ROLES = ['ADMIN', 'MANAGER'] as const
export type AppRole = (typeof APP_ROLES)[number]

export type CurrentUser = {
  username: string
  email: string | undefined
  roles: AppRole[]
}

/** The audience the backend requires in every access token. */
export const API_AUDIENCE = 'shift-planner-api'

const isAppRole = (role: string): role is AppRole => (APP_ROLES as readonly string[]).includes(role)

/** Builds the current user from the access token, keeping only the app's realm roles. */
export function toCurrentUser(token: KeycloakTokenParsed | undefined): CurrentUser {
  const roles = (token?.realm_access?.roles ?? []).filter(isAppRole)
  return {
    username: typeof token?.preferred_username === 'string' ? token.preferred_username : '',
    email: typeof token?.email === 'string' ? token.email : undefined,
    roles,
  }
}

export function hasRole(user: CurrentUser, role: AppRole): boolean {
  return user.roles.includes(role)
}

/** True when the token's `aud` claim (string or array) contains the API audience. */
export function hasApiAudience(token: KeycloakTokenParsed | undefined): boolean {
  const aud: unknown = token?.aud
  return Array.isArray(aud) ? aud.includes(API_AUDIENCE) : aud === API_AUDIENCE
}
