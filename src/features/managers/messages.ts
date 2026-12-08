import { errorMessage } from '../../api/errorMessages'
import { hasStatus } from '../../api/errors'

export const UNAVAILABLE_MESSAGE = 'The user directory is temporarily unavailable. Please try again in a moment.'

/** 503 (Keycloak unreachable, a plain problem without `code`) gets a retry message; everything else the shared copy. */
export function managersErrorMessage(error: unknown): string {
  return hasStatus(error, 503) ? UNAVAILABLE_MESSAGE : errorMessage(error)
}
