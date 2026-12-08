import createClient, { type FetchResponse, type MaybeOptionalInit } from 'openapi-fetch'
import type { HttpMethod, PathsWithMethod, RequiredKeysOf } from 'openapi-typescript-helpers'
import { getAccessToken, redirectToLogin } from '../auth'
import { config } from '../config'
import { ApiError, NetworkError } from './errors'
import type { paths } from './schema'

/**
 * Typed HTTP client for the backend API. Components and hooks never call `fetch` directly (enforced by
 * the `no-restricted-globals` rule in `.oxlintrc.json`): they use `api` (data or throw) or `rawClient`.
 *
 * CORS constraints of the backend: only GET, POST, PUT, DELETE and OPTIONS; request headers limited to
 * Authorization, Content-Type and If-Match; no exposed response headers. So: no PATCH, no custom headers,
 * and never read `Location`/`ETag` from a response: the new `version` comes from the response body.
 */

export type ApiClientOptions = {
  baseUrl?: string
  /** Returns the bearer token; `force` asks for a renewal even if the current one looks valid. */
  getToken?: (options?: { force?: boolean }) => Promise<string>
  /** Called once when a request is still unauthorized after a forced renewal (default: go to login). */
  onUnauthorized?: () => void | Promise<void>
  /** Test seam; defaults to the global `fetch`. */
  fetch?: (request: Request) => Promise<Response>
}

/**
 * `If-Match` for versioned PUT/DELETE: spread it into `params.header`. The version is sent as a plain
 * integer (`If-Match: 3`), not as a quoted ETag.
 *
 *     api.put('/stores/{id}', { params: { path: { id }, header: ifMatch(store.version) }, body })
 */
export function ifMatch(version: number): { 'If-Match': number } {
  if (!Number.isInteger(version) || version < 0) {
    throw new RangeError(`Invalid version for If-Match: ${version}`)
  }
  return { 'If-Match': version }
}

type Success<R> = Extract<R, { data: unknown }>['data']
// Same trick as openapi-fetch: `init` is optional only when no member of it is required.
type InitParam<Init> =
  RequiredKeysOf<Init> extends never ? [(Init & { [key: string]: unknown })?] : [Init & { [key: string]: unknown }]
type Method<M extends HttpMethod> = <
  P extends PathsWithMethod<paths, M>,
  I extends MaybeOptionalInit<paths[P], M>,
>(
  path: P,
  ...init: InitParam<I>
) => Promise<Success<FetchResponse<NonNullable<paths[P][M]>, I, 'application/json'>>>

export function createApiClient(options: ApiClientOptions = {}) {
  const getToken = options.getToken ?? getAccessToken
  const onUnauthorized = options.onUnauthorized ?? (() => redirectToLogin())
  const baseFetch = options.fetch ?? ((request: Request) => globalThis.fetch(request))

  async function send(request: Request): Promise<Response> {
    const retry = request.clone() // the body of a Request can be sent only once
    const first = await attempt(request, await getToken())
    if (first.status !== 401) return first

    // The server rejected the token: renew it once and retry once. A second 401 means the session is
    // unusable: start the login flow (no loop) and let the caller see the 401.
    void first.body?.cancel()?.catch(() => {})
    const second = await attempt(retry, await getToken({ force: true }))
    if (second.status === 401) {
      try {
        await onUnauthorized()
      } catch {
        // A failing login redirect must not hide the 401 from the caller.
      }
    }
    return second
  }

  async function attempt(request: Request, token: string): Promise<Response> {
    request.headers.set('Authorization', `Bearer ${token}`)
    try {
      return await baseFetch(request)
    } catch (error) {
      throw new NetworkError({ cause: error })
    }
  }

  const raw = createClient<paths>({ baseUrl: options.baseUrl ?? config.apiBaseUrl, fetch: send })

  function method(name: 'get' | 'post' | 'put' | 'delete'): Method<HttpMethod> {
    return (async (path: string, init?: object) => {
      const call = raw[name.toUpperCase() as 'GET'] as unknown as (
        path: string,
        init?: object,
      ) => Promise<{ data?: unknown; error?: unknown; response: Response }>
      const { data, error, response } = await call(path, init)
      if (!response.ok) throw ApiError.fromResponse(response, error)
      return data
    }) as unknown as Method<HttpMethod>
  }

  return {
    /** The underlying `openapi-fetch` client (returns `{ data, error, response }`, never throws on 4xx/5xx). */
    raw,
    /** Resolve with the response data or throw `ApiError` (HTTP errors) / `NetworkError` / auth errors. */
    get: method('get') as Method<'get'>,
    post: method('post') as Method<'post'>,
    put: method('put') as Method<'put'>,
    delete: method('delete') as Method<'delete'>,
  }
}

export type ApiClient = ReturnType<typeof createApiClient>

/** Shared client wired to the Keycloak session (`src/auth`). */
export const api = createApiClient()
