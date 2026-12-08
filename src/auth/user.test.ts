import { describe, expect, it } from 'vitest'
import { hasApiAudience, hasRole, toCurrentUser } from './user'

describe('toCurrentUser', () => {
  it('maps the token claims and keeps only the app realm roles', () => {
    const user = toCurrentUser({
      preferred_username: 'admin',
      email: 'admin@example.com',
      realm_access: { roles: ['default-roles-shift-planner', 'ADMIN', 'offline_access', 'MANAGER', 'uma_authorization'] },
    })
    expect(user).toEqual({ username: 'admin', email: 'admin@example.com', roles: ['ADMIN', 'MANAGER'] })
  })

  it('handles missing claims', () => {
    expect(toCurrentUser(undefined)).toEqual({ username: '', email: undefined, roles: [] })
    expect(toCurrentUser({ realm_access: { roles: ['admin', 'offline_access'] } }).roles).toEqual([])
  })
})

describe('hasRole', () => {
  it('checks the filtered roles', () => {
    const user = toCurrentUser({ realm_access: { roles: ['MANAGER', 'uma_authorization'] } })
    expect(hasRole(user, 'MANAGER')).toBe(true)
    expect(hasRole(user, 'ADMIN')).toBe(false)
  })
})

describe('hasApiAudience', () => {
  it.each([
    [['shift-planner-api', 'account'], true],
    ['shift-planner-api', true],
    [['account'], false],
    ['account', false],
    [undefined, false],
  ])('aud %j -> %s', (aud, expected) => {
    expect(hasApiAudience({ aud } as never)).toBe(expected)
  })
})
