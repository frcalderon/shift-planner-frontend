import { afterAll, afterEach, beforeAll } from 'vitest'
import { server } from './server'

/** MSW lifecycle shared by every test environment. Any request without a handler fails the test. */
export function setupMswLifecycle() {
  beforeAll(() => server.listen({ onUnhandledRequest: 'error' }))
  afterEach(() => server.resetHandlers())
  afterAll(() => server.close())
}
