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
  | 'refreshToken'
  | 'refreshTokenParsed'
  | 'timeSkew'
  | 'onTokenExpired'
  | 'onAuthRefreshSuccess'
>

/** A token is refreshed when it has less than this many seconds left. */
export const MIN_TOKEN_VALIDITY_SECONDS = 30

/** Delays between retries of a failed (transient) background refresh; the last one repeats. */
export const REFRESH_RETRY_DELAYS_MS = [5_000, 15_000, 30_000] as const

/**
 * The token could not be refreshed for a transient reason (network error, Keycloak briefly down),
 * but the session is still valid. Callers can show a connection problem and retry later.
 */
export class AuthUnavailableError extends Error {
  constructor(options?: ErrorOptions) {
    super('Cannot reach the login server to refresh the session.', options)
    this.name = 'AuthUnavailableError'
  }
}

/** The session is gone (refresh token expired or rejected); the user is being sent to login. */
export class SessionExpiredError extends Error {
  constructor(options?: ErrorOptions) {
    super('The session has expired; redirecting to login.', options)
    this.name = 'SessionExpiredError'
  }
}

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
  loginRedirectPending = false
}

/** Test seam: replaces how instances are created (pass nothing to restore the real adapter). */
export function setKeycloakFactory(next?: () => KeycloakClient): void {
  factory = next ?? defaultFactory
  resetKeycloak()
}

const initPromises = new WeakMap<KeycloakClient, Promise<boolean>>()
const tokenExpiredListeners = new WeakMap<KeycloakClient, () => void>()

/**
 * Initializes `client` at most once: concurrent or repeated calls (React StrictMode runs effects
 * twice) share the same promise. A failed init is forgotten so a retry can start over.
 */
export function initKeycloak(client: KeycloakClient): Promise<boolean> {
  let pending = initPromises.get(client)
  if (!pending) {
    // keycloak-js arms its expiry timer only if `onTokenExpired` is set when a token is stored, and
    // it captures the function at that moment. So a stable trampoline is installed before init,
    // and `startTokenRefresh` plugs the real handler in later (this also covers the first token).
    client.onTokenExpired = () => tokenExpiredListeners.get(client)?.()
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

let loginRedirectPending = false

/**
 * Sends the user to the Keycloak login page, coming back to the current URL afterwards. Calls
 * `login()` at most once, however many refreshes fail at the same time.
 */
export function redirectToLogin(client: KeycloakClient = getKeycloak()): Promise<void> {
  if (loginRedirectPending) return Promise.resolve()
  loginRedirectPending = true
  return client.login({ redirectUri: window.location.href }).catch((error: unknown) => {
    loginRedirectPending = false
    throw error
  })
}

/**
 * After a failed `updateToken`: true when the session cannot be renewed any more. keycloak-js
 * clears the tokens when the token endpoint rejects the refresh token (HTTP 400), and an expired
 * refresh token can never succeed. Anything else (network error, 5xx) is treated as transient.
 */
export function isSessionGone(client: KeycloakClient, now: number = Date.now()): boolean {
  if (!client.refreshToken) return true
  const exp = client.refreshTokenParsed?.exp
  if (exp === undefined) return false
  return exp - now / 1000 + (client.timeSkew ?? 0) <= 0
}

/**
 * Returns an access token valid for at least `MIN_TOKEN_VALIDITY_SECONDS`, refreshing it first if
 * needed. Rejects with `AuthUnavailableError` on transient failures (the session is kept), or with
 * `SessionExpiredError` after starting the redirect to login when the session is gone.
 * With `{ force: true }` the token is renewed even if it still looks valid (used by the API client
 * after a 401, when the server rejected a token the browser believed fresh, e.g. clock skew).
 */
export async function getAccessToken(options: { force?: boolean } = {}): Promise<string> {
  const client = getKeycloak()
  try {
    // keycloak-js: a negative minValidity always refreshes.
    await client.updateToken(options.force ? -1 : MIN_TOKEN_VALIDITY_SECONDS)
  } catch (error) {
    if (isSessionGone(client)) {
      void redirectToLogin(client)
      throw new SessionExpiredError({ cause: error })
    }
    throw new AuthUnavailableError({ cause: error })
  }
  if (!client.token) {
    throw new Error('Not authenticated.')
  }
  return client.token
}

/**
 * Keeps the token fresh: a timer fires shortly after the token enters the refresh window, and
 * `onTokenExpired` (armed before init, see `initKeycloak`) acts as a safety net. Any successful
 * refresh (also the ones triggered by `getAccessToken`) notifies `onRefreshed` and reschedules the
 * timer. A failed refresh sends the user to login (current URL kept) only when the session is gone;
 * transient failures keep the session and retry after `REFRESH_RETRY_DELAYS_MS`.
 * Returns a function that stops it.
 */
export function startTokenRefresh(client: KeycloakClient, onRefreshed: () => void): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined
  let failures = 0
  let stopped = false

  const setTimer = (delay: number) => {
    clearTimeout(timer)
    timer = setTimeout(refresh, delay)
  }
  const schedule = () => setTimer(msUntilRefresh(client))

  function refresh() {
    client.updateToken(MIN_TOKEN_VALIDITY_SECONDS).then(
      (refreshed) => {
        if (stopped || refreshed) return // a refresh already rescheduled through onAuthRefreshSuccess
        failures = 0
        // Still valid for longer than the window: wait for it (floor avoids a tight loop on clock drift).
        setTimer(Math.max(1_000, msUntilRefresh(client)))
      },
      () => {
        if (stopped) return
        if (isSessionGone(client)) {
          void redirectToLogin(client).catch(() => {})
          return
        }
        setTimer(REFRESH_RETRY_DELAYS_MS[Math.min(failures, REFRESH_RETRY_DELAYS_MS.length - 1)])
        failures++
      },
    )
  }

  client.onAuthRefreshSuccess = () => {
    failures = 0
    onRefreshed()
    schedule()
  }
  tokenExpiredListeners.set(client, refresh)
  schedule()

  return () => {
    stopped = true
    clearTimeout(timer)
    client.onAuthRefreshSuccess = undefined
    tokenExpiredListeners.delete(client)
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
