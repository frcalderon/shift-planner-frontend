import { describe, expect, it } from 'vitest'
import { clearLegacyState, LEGACY_STATE_KEY } from './legacyStorage'

describe('clearLegacyState', () => {
  it('removes the prototype state and leaves other keys alone', () => {
    localStorage.setItem(LEGACY_STATE_KEY, '{"version":2}')
    localStorage.setItem('shift-planner:lastStoreId', 's1')
    clearLegacyState()
    expect(localStorage.getItem(LEGACY_STATE_KEY)).toBeNull()
    expect(localStorage.getItem('shift-planner:lastStoreId')).toBe('s1')
  })

  it('does nothing when there is no prototype state', () => {
    expect(() => clearLegacyState()).not.toThrow()
  })
})
