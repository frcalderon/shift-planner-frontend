import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { StrictMode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createFakeKeycloak, defaultClaims, epochSeconds, type FakeKeycloak } from '../test/fakeKeycloak'

// Token expiries are whole epoch seconds: start the fake clock on a whole second so timer
// boundaries don't depend on the real sub-second time (flaky otherwise).
function useWholeSecondFakeTimers() {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
  vi.setSystemTime(new Date('2026-01-05T09:00:00.000Z'))
}
import { AuthProvider } from './AuthProvider'
import { setKeycloakFactory } from './keycloak'
import { useCurrentUser } from './useCurrentUser'
import { UserMenu } from './UserMenu'

function CurrentUserProbe() {
  const user = useCurrentUser()
  return <p>{`${user.username} ${user.email} ${user.roles.join(',')}`}</p>
}

function installFake(fake: FakeKeycloak = createFakeKeycloak()) {
  setKeycloakFactory(() => fake)
  return fake
}

/** Lets pending promises (init, updateToken) settle and React re-render. */
const flush = () => act(async () => {})

afterEach(() => {
  setKeycloakFactory()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('AuthProvider', () => {
  it('shows a loading screen, then renders children once authenticated', async () => {
    let resolveInit!: (value: boolean) => void
    const fake = installFake(
      createFakeKeycloak({
        init: () =>
          new Promise<boolean>((resolve) => {
            resolveInit = resolve
          }),
      }),
    )
    render(
      <AuthProvider>
        <CurrentUserProbe />
      </AuthProvider>,
    )
    expect(screen.getByRole('status')).toHaveTextContent('Signing in')

    fake.tokenParsed = defaultClaims()
    await act(async () => resolveInit(true))
    // Only the app roles are kept: default-roles-*, offline_access and uma_authorization are dropped.
    expect(screen.getByText('manager manager@example.com MANAGER')).toBeInTheDocument()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('shows an error with retry when Keycloak is unreachable, and retries with a fresh instance', async () => {
    const failing = createFakeKeycloak({ init: () => Promise.reject(new Error('network')) })
    const working = createFakeKeycloak()
    const instances = [failing, working]
    setKeycloakFactory(() => instances.shift()!)

    render(
      <AuthProvider>
        <CurrentUserProbe />
      </AuthProvider>,
    )
    expect(await screen.findByRole('alert')).toHaveTextContent('Cannot reach the login server')

    await userEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(await screen.findByText(/^manager /)).toBeInTheDocument()
    expect(failing.init).toHaveBeenCalledTimes(1)
    expect(working.init).toHaveBeenCalledTimes(1)
  })

  it('initializes Keycloak only once under StrictMode', async () => {
    const fake = installFake()
    render(
      <StrictMode>
        <AuthProvider>
          <CurrentUserProbe />
        </AuthProvider>
      </StrictMode>,
    )
    expect(await screen.findByText(/^manager /)).toBeInTheDocument()
    expect(fake.init).toHaveBeenCalledTimes(1)
  })

  it('warns in dev when the token audience does not include the API', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    installFake(createFakeKeycloak({ tokenParsed: { ...defaultClaims(), aud: 'account' } }))
    render(
      <AuthProvider>
        <CurrentUserProbe />
      </AuthProvider>,
    )
    expect(await screen.findByText(/^manager /)).toBeInTheDocument()
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('shift-planner-api'))
  })

  it('does not warn when the audience is correct', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    installFake()
    render(
      <AuthProvider>
        <CurrentUserProbe />
      </AuthProvider>,
    )
    expect(await screen.findByText(/^manager /)).toBeInTheDocument()
    expect(warn).not.toHaveBeenCalled()
  })

  it('logs out back to the app from the user menu', async () => {
    const fake = installFake()
    render(
      <AuthProvider>
        <UserMenu />
      </AuthProvider>,
    )
    expect(await screen.findByText('manager')).toBeInTheDocument()
    expect(screen.getByLabelText('Roles')).toHaveTextContent('MANAGER')

    await userEvent.click(screen.getByRole('button', { name: 'Logout' }))
    expect(fake.logout).toHaveBeenCalledWith({ redirectUri: `${window.location.origin}/` })
  })
})

describe('AuthProvider token refresh', () => {
  const renderAuthenticated = async (fake: FakeKeycloak) => {
    installFake(fake)
    render(
      <AuthProvider>
        <CurrentUserProbe />
      </AuthProvider>,
    )
    await flush()
    expect(screen.getByText(/^manager /)).toBeInTheDocument()
  }

  it('refreshes shortly before expiry and reschedules after each refresh', async () => {
    useWholeSecondFakeTimers()
    const fake = createFakeKeycloak()
    fake.updateToken.mockImplementation(async () => {
      fake.refreshTo('access-token-2', { ...defaultClaims(), exp: epochSeconds(300), preferred_username: 'renamed' })
      return true
    })
    await renderAuthenticated(fake)

    // Token lasts 300 s; the refresh fires when 25 s are left (inside the 30 s window).
    await act(async () => vi.advanceTimersByTime(274_000))
    expect(fake.updateToken).not.toHaveBeenCalled()
    await act(async () => vi.advanceTimersByTime(1_000))
    expect(fake.updateToken).toHaveBeenCalledTimes(1)
    expect(fake.updateToken).toHaveBeenCalledWith(30)
    // The new claims reach the UI.
    expect(screen.getByText(/^renamed /)).toBeInTheDocument()

    // Rescheduled from the new token's expiry: the session stays alive past 5 minutes.
    await act(async () => vi.advanceTimersByTime(275_000))
    expect(fake.updateToken).toHaveBeenCalledTimes(2)
    expect(fake.login).not.toHaveBeenCalled()
  })

  it('refreshes on onTokenExpired', async () => {
    const fake = createFakeKeycloak()
    await renderAuthenticated(fake)
    await act(async () => fake.onTokenExpired?.())
    expect(fake.updateToken).toHaveBeenCalledWith(30)
  })

  it('reschedules from the current token when updateToken resolves false', async () => {
    useWholeSecondFakeTimers()
    const fake = createFakeKeycloak()
    await renderAuthenticated(fake)
    // E.g. getAccessToken refreshed meanwhile through another path: the token is valid for 300 s again.
    fake.updateToken.mockImplementation(async () => {
      fake.tokenParsed = { ...defaultClaims(), exp: epochSeconds(300) }
      return false
    })

    await act(async () => vi.advanceTimersByTime(275_000))
    expect(fake.updateToken).toHaveBeenCalledTimes(1)
    await act(async () => vi.advanceTimersByTime(274_000))
    expect(fake.updateToken).toHaveBeenCalledTimes(1)
    await act(async () => vi.advanceTimersByTime(1_000))
    expect(fake.updateToken).toHaveBeenCalledTimes(2)
  })

  it('keeps the session and retries with backoff on transient refresh failures', async () => {
    useWholeSecondFakeTimers()
    const fake = createFakeKeycloak()
    fake.updateToken.mockRejectedValue(new TypeError('Failed to fetch'))
    await renderAuthenticated(fake)

    await act(async () => vi.advanceTimersByTime(275_000))
    expect(fake.updateToken).toHaveBeenCalledTimes(1)
    // Retries after 5 s, 15 s, 30 s, then every 30 s.
    for (const [delay, calls] of [[5_000, 2], [15_000, 3], [30_000, 4], [30_000, 5]] as const) {
      await act(async () => vi.advanceTimersByTime(delay - 1))
      expect(fake.updateToken).toHaveBeenCalledTimes(calls - 1)
      await act(async () => vi.advanceTimersByTime(1))
      expect(fake.updateToken).toHaveBeenCalledTimes(calls)
    }
    expect(fake.login).not.toHaveBeenCalled()
    expect(screen.getByText(/^manager /)).toBeInTheDocument()

    // Keycloak is back: the next retry succeeds and the normal schedule resumes.
    fake.updateToken.mockImplementation(async () => {
      fake.refreshTo('access-token-2')
      return true
    })
    await act(async () => vi.advanceTimersByTime(30_000))
    expect(fake.updateToken).toHaveBeenCalledTimes(6)
    await act(async () => vi.advanceTimersByTime(274_000))
    expect(fake.updateToken).toHaveBeenCalledTimes(6)
  })

  it('redirects to login preserving the current URL when the refresh token is rejected', async () => {
    useWholeSecondFakeTimers()
    window.history.replaceState(null, '', '/employees/e7')
    const fake = createFakeKeycloak()
    fake.updateToken.mockImplementation(async () => {
      fake.expireSession()
      throw new Error('400 invalid_grant')
    })
    await renderAuthenticated(fake)

    await act(async () => vi.advanceTimersByTime(275_000))
    expect(fake.login).toHaveBeenCalledTimes(1)
    expect(fake.login).toHaveBeenCalledWith({ redirectUri: `${window.location.origin}/employees/e7` })
  })

  it('stops refreshing after unmount', async () => {
    useWholeSecondFakeTimers()
    const fake = createFakeKeycloak()
    installFake(fake)
    const { unmount } = render(
      <AuthProvider>
        <CurrentUserProbe />
      </AuthProvider>,
    )
    await flush()
    unmount()
    await act(async () => vi.advanceTimersByTime(600_000))
    await act(async () => fake.onTokenExpired?.())
    expect(fake.updateToken).not.toHaveBeenCalled()
  })
})
