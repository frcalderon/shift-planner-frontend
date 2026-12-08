import { describe, expect, it } from 'vitest'
import { diffSelection, filterStores, hasChanges, idsToSave, managerDisplayName, toggleId } from './selection'

const stores = [
  { id: 'a', name: 'Downtown', address: '12 Main Street' },
  { id: 'b', name: 'Uptown', address: null },
  { id: 'c', name: 'Harbor', address: 'Dock 4' },
]

describe('toggleId', () => {
  it('adds an absent id and removes a present one', () => {
    expect(toggleId(['a'], 'b')).toEqual(['a', 'b'])
    expect(toggleId(['a', 'b'], 'a')).toEqual(['b'])
  })
})

describe('filterStores', () => {
  it('returns everything for an empty or blank query', () => {
    expect(filterStores(stores, '')).toHaveLength(3)
    expect(filterStores(stores, '   ')).toHaveLength(3)
  })
  it('matches name or address, ignoring case and surrounding spaces', () => {
    expect(filterStores(stores, ' UPTOWN ').map((s) => s.id)).toEqual(['b'])
    expect(filterStores(stores, 'dock').map((s) => s.id)).toEqual(['c'])
    expect(filterStores(stores, 'zzz')).toEqual([])
  })
})

describe('diffSelection and hasChanges', () => {
  it('reports added and removed ids, ignoring order and duplicates', () => {
    expect(diffSelection(['a', 'b'], ['b', 'c', 'c'])).toEqual({ added: ['c'], removed: ['a'] })
    expect(hasChanges(['a', 'b'], ['b', 'a'])).toBe(false)
    expect(hasChanges([], [])).toBe(false)
    expect(hasChanges(['a'], [])).toBe(true)
  })
})

describe('idsToSave', () => {
  it('drops duplicates and ids of stores that no longer exist', () => {
    expect(idsToSave(['a', 'gone', 'a', 'c'], stores)).toEqual(['a', 'c'])
    expect(idsToSave([], stores)).toEqual([])
  })
})

describe('managerDisplayName', () => {
  it('uses first and last name, falling back to the username', () => {
    expect(managerDisplayName({ username: 'marta', firstName: 'Marta', lastName: 'Gómez' })).toBe('Marta Gómez')
    expect(managerDisplayName({ username: 'marta', firstName: 'Marta', lastName: null })).toBe('Marta')
    expect(managerDisplayName({ username: 'manager' })).toBe('manager')
  })
})
