import { describe, expect, it } from 'vitest'
import { ACTIONS, can, hasAnyRole, type Action } from './permissions'

const ADMIN_ONLY: Action[] = [
  'store.create',
  'store.update',
  'store.delete',
  'employee.create',
  'employee.update',
  'employee.delete',
  'week.close',
  'balance.adjust',
  'managers.manage',
]
const BOTH: Action[] = ['week.publish', 'schedule.edit']

describe('permission matrix', () => {
  it('covers every action', () => {
    expect([...ADMIN_ONLY, ...BOTH].sort()).toEqual([...ACTIONS].sort())
  })

  it.each(ACTIONS)('ADMIN can %s', (action) => {
    expect(can(['ADMIN'], action)).toBe(true)
  })

  it.each(ADMIN_ONLY)('MANAGER cannot %s', (action) => {
    expect(can(['MANAGER'], action)).toBe(false)
  })

  it.each(BOTH)('MANAGER can %s', (action) => {
    expect(can(['MANAGER'], action)).toBe(true)
  })

  it('a user with both roles has the ADMIN powers', () => {
    expect(can(['MANAGER', 'ADMIN'], 'store.create')).toBe(true)
  })

  it.each(ACTIONS)('a user without roles cannot %s', (action) => {
    expect(can([], action)).toBe(false)
  })

  it('detects whether there is any app role', () => {
    expect(hasAnyRole([])).toBe(false)
    expect(hasAnyRole(['MANAGER'])).toBe(true)
  })
})
