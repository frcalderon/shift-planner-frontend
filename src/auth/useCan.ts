import { can, hasAnyRole, type Action } from './permissions'
import { useCurrentUser } from './useCurrentUser'

/** Whether the current user may perform `action` (UX only; the backend enforces it). */
export function useCan(action: Action): boolean {
  return can(useCurrentUser().roles, action)
}

/** Whether the current user has any app role at all. */
export function useHasAccess(): boolean {
  return hasAnyRole(useCurrentUser().roles)
}
