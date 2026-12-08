import { describe, expect, it, vi } from 'vitest'
import { ApiError, NetworkError } from '../api/errors'
import { createQueryClient, shouldRetry } from './queryClient'

const api = (status: number) => new ApiError({ status })

describe('retry policy', () => {
  it.each([400, 401, 403, 404, 409, 412, 428])('never retries a %i', (status) => {
    expect(shouldRetry(0, api(status))).toBe(false)
  })

  it.each([500, 502, 503])('retries a %i up to twice', (status) => {
    expect(shouldRetry(0, api(status))).toBe(true)
    expect(shouldRetry(1, api(status))).toBe(true)
    expect(shouldRetry(2, api(status))).toBe(false)
  })

  it('retries network errors up to twice', () => {
    expect(shouldRetry(0, new NetworkError())).toBe(true)
    expect(shouldRetry(2, new NetworkError())).toBe(false)
  })

  it('is installed as the default for queries, and mutations never retry', () => {
    const defaults = createQueryClient(vi.fn()).getDefaultOptions()
    expect(defaults.queries?.retry).toBe(shouldRetry)
    expect(defaults.mutations?.retry).toBe(false)
  })
})
