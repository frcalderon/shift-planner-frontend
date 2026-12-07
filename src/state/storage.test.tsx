import { beforeEach, describe, expect, it } from 'vitest'
import { INITIAL_STATE } from './reducer'
import { loadState, saveState } from './storage'

const KEY = 'shift-planner:state'

describe('storage', () => {
  beforeEach(() => localStorage.clear())

  it('returns null when nothing is saved', () => {
    expect(loadState()).toBeNull()
  })

  it('round-trips a v2 state', () => {
    saveState(INITIAL_STATE)
    expect(loadState()).toEqual(INITIAL_STATE)
  })

  it('discards a v1 payload', () => {
    localStorage.setItem(KEY, JSON.stringify({ ...INITIAL_STATE, version: 1 }))
    expect(loadState()).toBeNull()
  })

  it('returns null for corrupt JSON', () => {
    localStorage.setItem(KEY, '{not json')
    expect(loadState()).toBeNull()
  })
})
