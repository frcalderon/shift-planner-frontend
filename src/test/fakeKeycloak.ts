import { vi } from 'vitest'
import type { KeycloakTokenParsed } from 'keycloak-js'
import type { KeycloakClient } from '../auth/keycloak'

export type FakeKeycloak = KeycloakClient & {
  init: ReturnType<typeof vi.fn<KeycloakClient['init']>>
  login: ReturnType<typeof vi.fn<KeycloakClient['login']>>
  logout: ReturnType<typeof vi.fn<KeycloakClient['logout']>>
  updateToken: ReturnType<typeof vi.fn<KeycloakClient['updateToken']>>
  /** Simulates the token endpoint rejecting the refresh token (keycloak-js clears the tokens). */
  expireSession: () => void
  /** Simulates a successful token refresh: new token/claims, then `onAuthRefreshSuccess`. */
  refreshTo: (token: string, claims?: KeycloakTokenParsed) => void
}

type Options = {
  /** What `init()` does; defaults to authenticating. */
  init?: KeycloakClient['init']
  token?: string
  tokenParsed?: KeycloakTokenParsed
}

/** Seconds since the epoch, `offset` seconds from now (follows fake timers). */
export const epochSeconds = (offset = 0) => Math.floor(Date.now() / 1000) + offset

export const defaultClaims = (): KeycloakTokenParsed => ({
  exp: epochSeconds(300),
  preferred_username: 'manager',
  email: 'manager@example.com',
  // keycloak-js types `aud` as a string, but Keycloak sends an array when there are several audiences.
  aud: ['shift-planner-api', 'account'] as unknown as string,
  realm_access: { roles: ['MANAGER', 'default-roles-shift-planner', 'offline_access', 'uma_authorization'] },
})

/** A keycloak-js stand-in with no network: every method is a `vi.fn`. */
export function createFakeKeycloak(options: Options = {}): FakeKeycloak {
  const fake = {
    token: undefined,
    tokenParsed: undefined,
    refreshToken: undefined,
    refreshTokenParsed: undefined,
    timeSkew: 0,
    onTokenExpired: undefined,
    onAuthRefreshSuccess: undefined,
  } as unknown as FakeKeycloak

  fake.init = vi.fn<KeycloakClient['init']>(
    options.init ??
      (async () => {
        fake.token = options.token ?? 'access-token-1'
        fake.tokenParsed = options.tokenParsed ?? defaultClaims()
        fake.refreshToken = 'refresh-token-1'
        fake.refreshTokenParsed = { exp: epochSeconds(1800) }
        return true
      }),
  )
  fake.login = vi.fn<KeycloakClient['login']>(async () => {})
  fake.logout = vi.fn<KeycloakClient['logout']>(async () => {})
  fake.updateToken = vi.fn<KeycloakClient['updateToken']>(async () => false)
  fake.expireSession = () => {
    fake.token = undefined
    fake.tokenParsed = undefined
    fake.refreshToken = undefined
    fake.refreshTokenParsed = undefined
  }
  fake.refreshTo = (token, claims = { ...defaultClaims() }) => {
    fake.token = token
    fake.tokenParsed = claims
    fake.onAuthRefreshSuccess?.()
  }
  return fake
}
