import Keycloak from 'keycloak-js'
import { config } from '../config'

/**
 * The subset of the keycloak-js instance the app uses. Tests inject a fake through
 * `setKeycloakFactory` instead of talking to a real Keycloak.
 */
export type KeycloakClient = Pick<
  Keycloak,
  | 'init'
  | 'login'
  | 'logout'
  | 'updateToken'
  | 'token'
  | 'tokenParsed'
  | 'timeSkew'
  | 'onTokenExpired'
  | 'onAuthRefreshSuccess'
>

/** A token is refreshed when it has less than this many seconds left. */
export const MIN_TOKEN_VALIDITY_SECONDS = 30

const defaultFactory = (): KeycloakClient =>
  new Keycloak({ url: config.keycloakUrl, realm: config.keycloakRealm, clientId: config.keycloakClientId })

let factory: () => KeycloakClient = defaultFactory
let instance: KeycloakClient | undefined

/** Shared instance, created lazily on first use. Tokens live only in this object (memory). */
export function getKeycloak(): KeycloakClient {
  instance ??= factory()
  return instance
}

/**
 * Drops the current instance so the next `getKeycloak()` creates a fresh one. keycloak-js only
 * allows `init()` once per instance, so retrying after a failed init needs a new instance.
 */
export function resetKeycloak(): void {
  instance = undefined
}

/** Test seam: replaces how instances are created (pass nothing to restore the real adapter). */
export function setKeycloakFactory(next?: () => KeycloakClient): void {
  factory = next ?? defaultFactory
  instance = undefined
}

const initPromises = new WeakMap<KeycloakClient, Promise<boolean>>()

/**
 * Initializes `client` at most once: concurrent or repeated calls (React StrictMode runs effects
 * twice) share the same promise. A failed init is forgotten so a retry can start over.
 */
export function initKeycloak(client: KeycloakClient): Promise<boolean> {
  let pending = initPromises.get(client)
  if (!pending) {
    pending = client.init({
      onLoad: 'login-required',
      pkceMethod: 'S256',
      checkLoginIframe: false,
      responseMode: 'fragment',
    })
    pending.catch(() => initPromises.delete(client))
    initPromises.set(client, pending)
  }
  return pending
}

/** Sends the user to the Keycloak login page, coming back to the current URL afterwards. */
export function redirectToLogin(client: KeycloakClient = getKeycloak()): Promise<void> {
  return client.login({ redirectUri: window.location.href })
}

/**
 * Returns an access token valid for at least `MIN_TOKEN_VALIDITY_SECONDS`, refreshing it first if
 * needed. If the session cannot be renewed, redirects to login and rejects.
 */
export async function getAccessToken(): Promise<string> {
  const client = getKeycloak()
  try {
    await client.updateToken(MIN_TOKEN_VALIDITY_SECONDS)
  } catch {
    void redirectToLogin(client)
    throw new Error('The session has expired; redirecting to login.')
  }
  if (!client.token) {
    throw new Error('Not authenticated.')
  }
  return client.token
}

/**
 * Keeps the token fresh: a timer fires shortly after the token enters the refresh window, and
 * `onTokenExpired` acts as a safety net. Any successful refresh (also the ones triggered by
 * `getAccessToken`) notifies `onRefreshed` and reschedules the timer; a failed one sends the user
 * back to login with the current URL. Returns a function that stops it.
 */
export function startTokenRefresh(client: KeycloakClient, onRefreshed: () => void): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined

  const refresh = () => {
    client.updateToken(MIN_TOKEN_VALIDITY_SECONDS).catch(() => redirectToLogin(client))
  }
  const schedule = () => {
    clearTimeout(timer)
    timer = setTimeout(refresh, msUntilRefresh(client))
  }

  client.onAuthRefreshSuccess = () => {
    onRefreshed()
    schedule()
  }
  client.onTokenExpired = refresh
  schedule()

  return () => {
    clearTimeout(timer)
    client.onAuthRefreshSuccess = undefined
    client.onTokenExpired = undefined
  }
}

/**
 * Milliseconds until the token enters the refresh window (a few seconds inside it, so
 * `updateToken(MIN_TOKEN_VALIDITY_SECONDS)` does refresh). Never negative.
 */
export function msUntilRefresh(client: KeycloakClient, now: number = Date.now()): number {
  const exp = client.tokenParsed?.exp
  if (exp === undefined) return 0
  const expiresInSeconds = exp - now / 1000 + (client.timeSkew ?? 0)
  return Math.max(0, (expiresInSeconds - MIN_TOKEN_VALIDITY_SECONDS + 5) * 1000)
}
