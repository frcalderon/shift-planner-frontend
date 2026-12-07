import { afterEach, describe, expect, it } from 'vitest'
import { createFakeKeycloak, epochSeconds } from '../test/fakeKeycloak'
import { getAccessToken, getKeycloak, initKeycloak, msUntilRefresh, resetKeycloak, setKeycloakFactory } from './keycloak'

afterEach(() => setKeycloakFactory())

describe('getKeycloak', () => {
  it('creates the instance lazily, once, until reset', () => {
    let created = 0
    setKeycloakFactory(() => {
      created++
      return createFakeKeycloak()
    })
    expect(created).toBe(0)
    const first = getKeycloak()
    expect(getKeycloak()).toBe(first)
    expect(created).toBe(1)
    resetKeycloak()
    expect(getKeycloak()).not.toBe(first)
    expect(created).toBe(2)
  })
})

describe('initKeycloak', () => {
  it('calls init once with login-required + PKCE and shares the promise', async () => {
    const fake = createFakeKeycloak()
    const [a, b] = [initKeycloak(fake), initKeycloak(fake)]
    expect(a).toBe(b)
    await expect(a).resolves.toBe(true)
    expect(fake.init).toHaveBeenCalledTimes(1)
    expect(fake.init).toHaveBeenCalledWith({
      onLoad: 'login-required',
      pkceMethod: 'S256',
      checkLoginIframe: false,
      responseMode: 'fragment',
    })
  })

  it('forgets a failed init so it can be retried', async () => {
    const fake = createFakeKeycloak({ init: async () => Promise.reject(new Error('down')) })
    await expect(initKeycloak(fake)).rejects.toThrow('down')
    await expect(initKeycloak(fake)).rejects.toThrow('down')
    expect(fake.init).toHaveBeenCalledTimes(2)
  })
})

describe('getAccessToken', () => {
  it('ensures a fresh token before returning it', async () => {
    const fake = createFakeKeycloak()
    fake.updateToken.mockImplementation(async () => {
      fake.token = 'refreshed-token'
      return true
    })
    setKeycloakFactory(() => fake)
    await expect(getAccessToken()).resolves.toBe('refreshed-token')
    expect(fake.updateToken).toHaveBeenCalledWith(30)
  })

  it('redirects to login with the current URL when the session cannot be renewed', async () => {
    window.history.replaceState(null, '', '/stores/s1?tab=hours')
    const fake = createFakeKeycloak()
    fake.updateToken.mockRejectedValue(new Error('expired'))
    setKeycloakFactory(() => fake)
    await expect(getAccessToken()).rejects.toThrow(/expired/)
    expect(fake.login).toHaveBeenCalledWith({ redirectUri: `${window.location.origin}/stores/s1?tab=hours` })
  })
})

describe('msUntilRefresh', () => {
  it('waits until a few seconds inside the 30 s refresh window', () => {
    const fake = createFakeKeycloak()
    fake.tokenParsed = { exp: epochSeconds(300) }
    const ms = msUntilRefresh(fake)
    expect(ms).toBeGreaterThan(274_000)
    expect(ms).toBeLessThanOrEqual(275_000)
  })

  it('is zero for tokens already in the window or without exp', () => {
    const fake = createFakeKeycloak()
    fake.tokenParsed = { exp: epochSeconds(10) }
    expect(msUntilRefresh(fake)).toBe(0)
    fake.tokenParsed = {}
    expect(msUntilRefresh(fake)).toBe(0)
  })
})
