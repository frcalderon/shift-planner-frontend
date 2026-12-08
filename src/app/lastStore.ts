export const LAST_STORE_KEY = 'shift-planner:lastStoreId'

export function readLastStoreId(): string | null {
  try {
    return localStorage.getItem(LAST_STORE_KEY)
  } catch {
    return null
  }
}

export function saveLastStoreId(storeId: string): void {
  try {
    localStorage.setItem(LAST_STORE_KEY, storeId)
  } catch {
    // Storage unavailable (private mode, quota): the redirect just falls back to /stores.
  }
}

/** Forgets the remembered store (it no longer exists), so `/` stops redirecting to it. */
export function clearLastStoreId(): void {
  try {
    localStorage.removeItem(LAST_STORE_KEY)
  } catch {
    // Storage unavailable: nothing to clear.
  }
}
