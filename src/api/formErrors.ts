import { useCallback, useState } from 'react'
import { fieldErrorMessage } from './errorMessages'
import { isApiError } from './errors'

/**
 * Maps the `errors[]` of a 400 problem onto form fields. Framework-agnostic: the form decides how to store
 * and show the messages. Field paths use the backend notation (`name`, `days[0].opensAt`).
 */

/** Splits `days[0].opensAt` into `['days', 0, 'opensAt']` (numbers for array indexes). */
export function parseFieldPath(path: string): (string | number)[] {
  const segments: (string | number)[] = []
  for (const match of path.matchAll(/([^.[\]]+)|\[(\d+)\]/g)) {
    segments.push(match[2] !== undefined ? Number(match[2]) : match[1])
  }
  return segments
}

/** Canonical path string: `days[0].opensAt`. Useful as a lookup key. */
export function formatFieldPath(segments: (string | number)[]): string {
  return segments.reduce<string>(
    (path, segment) => (typeof segment === 'number' ? `${path}[${segment}]` : path ? `${path}.${segment}` : segment),
    '',
  )
}

/**
 * Calls `setFieldError(path, message)` once per field error of `error` (the first message wins per field)
 * and returns the paths it set. Does nothing, and returns `[]`, for errors that are not validation problems.
 */
export function applyServerErrors(error: unknown, setFieldError: (path: string, message: string) => void): string[] {
  if (!isApiError(error) || error.status !== 400 || !error.errors) return []
  const applied: string[] = []
  for (const fieldError of error.errors) {
    const path = formatFieldPath(parseFieldPath(fieldError.field))
    if (applied.includes(path)) continue
    applied.push(path)
    setFieldError(path, fieldErrorMessage(fieldError))
  }
  return applied
}

/** Messages for `field` or `[]`-style paths, e.g. `errors['days[0].opensAt']`. */
export type ServerFieldErrors = Record<string, string>

/**
 * State helper for forms: `apply(error)` stores the messages (returns `true` if any), `clear()` empties them,
 * `errors[path]` is the message to show next to an input. A field that is edited should call `clear(path)`.
 */
export function useServerFieldErrors() {
  const [errors, setErrors] = useState<ServerFieldErrors>({})

  const apply = useCallback((error: unknown) => {
    const next: ServerFieldErrors = {}
    const applied = applyServerErrors(error, (path, message) => {
      next[path] = message
    })
    setErrors(next)
    return applied.length > 0
  }, [])

  const clear = useCallback((path?: string) => {
    setErrors((current) => {
      if (path === undefined) return Object.keys(current).length === 0 ? current : {}
      if (!(path in current)) return current
      const { [path]: _removed, ...rest } = current
      return rest
    })
  }, [])

  return { errors, apply, clear }
}
