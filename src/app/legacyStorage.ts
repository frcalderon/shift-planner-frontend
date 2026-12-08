/** Key used by the retired local-first prototype to persist its single local week. */
export const LEGACY_STATE_KEY = 'shift-planner:state'

/** Drops the prototype's data (it is discarded, not migrated). Safe to call on every startup. */
export function clearLegacyState(): void {
  try {
    localStorage.removeItem(LEGACY_STATE_KEY)
  } catch {
    // Storage unavailable: nothing to clear.
  }
}
