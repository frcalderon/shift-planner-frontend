import { setupServer } from 'msw/node'
import type { RequestHandler } from 'msw'

/** Handlers active in every test. Keep empty: each test registers its own with `server.use(...)`. */
export const defaultHandlers: RequestHandler[] = []

export const server = setupServer(...defaultHandlers)
