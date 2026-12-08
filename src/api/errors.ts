import type { FieldError } from './types'

/** Root members of a problem body that `ApiError` models explicitly; everything else goes to `extras`. */
const KNOWN_MEMBERS = new Set(['type', 'title', 'status', 'detail', 'instance', 'code', 'errors'])

/**
 * An HTTP error answered by the API. Logic must rely on `status`, `code` and `errors[].code`, never on
 * `title`/`detail`/`message` (human-readable English). Members of the problem body that are not part of
 * the RFC 9457 core (for example `conflictingShiftId`, `dayOfWeek`, `opensAt`, `closesAt`, `email`,
 * `employeeId`) are kept untouched in `extras`.
 */
export class ApiError extends Error {
  readonly status: number
  readonly title: string
  readonly detail?: string
  /** Stable UPPER_SNAKE_CASE code of a violated business rule (409 and some 4xx). */
  readonly code?: string
  /** Field errors of a validation problem (400). */
  readonly errors?: FieldError[]
  readonly extras: Record<string, unknown>
  /** True when the body was an `application/problem+json` document; false for any other error response. */
  readonly isProblem: boolean

  constructor(init: {
    status: number
    title?: string
    detail?: string
    code?: string
    errors?: FieldError[]
    extras?: Record<string, unknown>
    isProblem?: boolean
  }) {
    const title = init.title ?? `HTTP ${init.status}`
    super(init.detail ? `${title}: ${init.detail}` : title)
    this.name = 'ApiError'
    this.status = init.status
    this.title = title
    this.detail = init.detail
    this.code = init.code
    this.errors = init.errors
    this.extras = init.extras ?? {}
    this.isProblem = init.isProblem ?? false
  }

  /**
   * Builds an error from a response and its already-read body (`openapi-fetch` reads it: parsed JSON,
   * or text when it is not JSON).
   */
  static fromResponse(response: Response, body: unknown): ApiError {
    const contentType = response.headers.get('content-type') ?? ''
    if (contentType.includes('json') && isRecord(body)) {
      const extras: Record<string, unknown> = {}
      for (const [key, value] of Object.entries(body)) {
        if (!KNOWN_MEMBERS.has(key)) extras[key] = value
      }
      return new ApiError({
        status: response.status,
        title: typeof body.title === 'string' ? body.title : undefined,
        detail: typeof body.detail === 'string' ? body.detail : undefined,
        code: typeof body.code === 'string' ? body.code : undefined,
        errors: parseFieldErrors(body.errors),
        extras,
        isProblem: contentType.includes('problem+json'),
      })
    }
    return new ApiError({ status: response.status, title: response.statusText || undefined })
  }
}

/** The request never got an HTTP answer (offline, DNS, CORS, server down). Safe to retry later. */
export class NetworkError extends Error {
  constructor(options?: ErrorOptions) {
    super('Cannot reach the server.', options)
    this.name = 'NetworkError'
  }
}

/** Keeps only well-formed `{ field, code }` items (a malformed body must not crash the error handling). */
function parseFieldErrors(value: unknown): FieldError[] | undefined {
  if (!Array.isArray(value)) return undefined
  return value
    .filter((item): item is Record<string, unknown> => isRecord(item) && typeof item.field === 'string' && typeof item.code === 'string')
    .map((item) => ({
      field: item.field as string,
      code: item.code as string,
      message: typeof item.message === 'string' ? item.message : '',
    }))
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError
}

/** True for an `ApiError` carrying the business `code` (e.g. `hasCode(err, 'SHIFT_OVERLAP')`). */
export function hasCode(error: unknown, code: string): error is ApiError {
  return isApiError(error) && error.code === code
}

/** True for an `ApiError` with that HTTP status (e.g. 412 stale version, 428 missing `If-Match`). */
export function hasStatus(error: unknown, status: number): error is ApiError {
  return isApiError(error) && error.status === status
}
