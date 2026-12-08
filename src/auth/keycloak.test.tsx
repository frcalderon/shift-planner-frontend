import { afterEach, describe, expect, it } from 'vitest'
import { createFakeKeycloak, epochSeconds } from '../test/fakeKeycloak'
import {
  AuthUnavailableError,
  getAccessToken,
  getKeycloak,
  initKeycloak,
  isSessionGone,
  msUntilRefresh,
  resetKeycloak,
  SessionExpiredError,
  setKeycloakFactory,
} from './keycloak'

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

  it('arms the onTokenExpired backup before init, so it covers the first token', async () => {
    const fake = createFakeKeycloak()
    let handlerAtInit: unknown
    fake.init.mockImplementation(async () => {
      handlerAtInit = fake.onTokenExpired
      return true
    })
    await initKeycloak(fake)
    expect(handlerAtInit).toBeTypeOf('function')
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

  it('forces a refresh with { force: true }', async () => {
    const fake = createFakeKeycloak()
    fake.token = 'some-token'
    setKeycloakFactory(() => fake)
    await getAccessToken({ force: true })
    expect(fake.updateToken).toHaveBeenCalledWith(-1)
  })

  it('redirects to login (once) with the current URL when the refresh token has expired', async () => {
    window.history.replaceState(null, '', '/stores/s1?tab=hours')
    const fake = createFakeKeycloak()
    await fake.init()
    fake.refreshTokenParsed = { exp: epochSeconds(-1) }
    fake.updateToken.mockRejectedValue(new Error('expired'))
    setKeycloakFactory(() => fake)

    const results = await Promise.allSettled([getAccessToken(), getAccessToken()])
    for (const result of results) {
      expect(result.status).toBe('rejected')
      expect((result as PromiseRejectedResult).reason).toBeInstanceOf(SessionExpiredError)
    }
    expect(fake.login).toHaveBeenCalledTimes(1)
    expect(fake.login).toHaveBeenCalledWith({ redirectUri: `${window.location.origin}/stores/s1?tab=hours` })
  })

  it('redirects to login when the token endpoint rejected the refresh token', async () => {
    const fake = createFakeKeycloak()
    await fake.init()
    fake.updateToken.mockImplementation(async () => {
      fake.expireSession()
      throw new Error('400')
    })
    setKeycloakFactory(() => fake)
    await expect(getAccessToken()).rejects.toBeInstanceOf(SessionExpiredError)
    expect(fake.login).toHaveBeenCalledTimes(1)
  })

  it('keeps the session and throws AuthUnavailableError on transient failures', async () => {
    const fake = createFakeKeycloak()
    await fake.init()
    fake.updateToken.mockRejectedValue(new TypeError('Failed to fetch'))
    setKeycloakFactory(() => fake)
    await expect(getAccessToken()).rejects.toBeInstanceOf(AuthUnavailableError)
    expect(fake.login).not.toHaveBeenCalled()
  })
})

describe('isSessionGone', () => {
  it('is true without a refresh token or when it has expired, false otherwise', async () => {
    const fake = createFakeKeycloak()
    expect(isSessionGone(fake)).toBe(true)
    await fake.init()
    expect(isSessionGone(fake)).toBe(false)
    fake.refreshTokenParsed = { exp: epochSeconds(-5) }
    expect(isSessionGone(fake)).toBe(true)
    fake.refreshTokenParsed = {}
    expect(isSessionGone(fake)).toBe(false)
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
