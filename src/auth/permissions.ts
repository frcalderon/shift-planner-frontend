import type { AppRole } from './user'

/**
 * What the UI may offer, mirroring the backend role matrix. This is UX only: the backend enforces it
 * (403), so hiding an action here is never a security measure.
 */
export const ACTIONS = [
  'store.create',
  'store.update',
  'store.delete',
  'employee.create',
  'employee.update',
  'employee.delete',
  'week.close',
  'balance.adjust',
  'managers.manage',
  // Allowed for both roles; listed so the matrix is explicit and tested.
  'week.publish',
  'schedule.edit',
] as const
export type Action = (typeof ACTIONS)[number]

const ADMIN_ONLY: ReadonlySet<Action> = new Set<Action>([
  'store.create',
  'store.update',
  'store.delete',
  'employee.create',
  'employee.update',
  'employee.delete',
  'week.close',
  'balance.adjust',
  'managers.manage',
])

/** Pure permission check: ADMIN can do everything, MANAGER everything except the ADMIN-only actions. */
export function can(roles: readonly AppRole[], action: Action): boolean {
  if (roles.includes('ADMIN')) return true
  if (roles.includes('MANAGER')) return !ADMIN_ONLY.has(action)
  return false
}

/** True when the user has at least one app role (a token with neither role gets 403 on every API call). */
export function hasAnyRole(roles: readonly AppRole[]): boolean {
  return roles.length > 0
}
