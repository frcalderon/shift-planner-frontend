import { http, HttpResponse } from 'msw'
import { describe, expect, it, vi } from 'vitest'
import { server } from '../test/server'
import { config } from '../config'
import { createApiClient, ifMatch } from './client'
import { ApiError, hasCode, hasStatus, isApiError, NetworkError } from './errors'

const url = (path: string) => `${config.apiBaseUrl}${path}`
const STORE = { id: 's1', name: 'Downtown', version: 3 }
const problem = (body: object, status: number) =>
  HttpResponse.json(body, { status, headers: { 'Content-Type': 'application/problem+json' } })

function setup(tokens: string[] = ['t1', 't2']) {
  const getToken = vi.fn(async (_options?: { force?: boolean }) => tokens[Math.min(getToken.mock.calls.length - 1, tokens.length - 1)])
  const onUnauthorized = vi.fn()
  return { api: createApiClient({ getToken, onUnauthorized }), getToken, onUnauthorized }
}

describe('authorization', () => {
  it('sends the bearer token and returns the data', async () => {
    let auth: string | null = null
    server.use(
      http.get(url('/stores/:id'), ({ request }) => {
        auth = request.headers.get('Authorization')
        return HttpResponse.json(STORE)
      }),
    )
    const { api, onUnauthorized } = setup()
    await expect(api.get('/stores/{id}', { params: { path: { id: 's1' } } })).resolves.toEqual(STORE)
    expect(auth).toBe('Bearer t1')
    expect(onUnauthorized).not.toHaveBeenCalled()
  })

  it('on 401 forces one renewal and retries once with the new token', async () => {
    const seen: (string | null)[] = []
    server.use(
      http.post(url('/stores'), async ({ request }) => {
        seen.push(request.headers.get('Authorization'))
        const body = await request.json()
        return seen.length === 1 ? new HttpResponse(null, { status: 401 }) : HttpResponse.json({ ...STORE, ...(body as object) }, { status: 201 })
      }),
    )
    const { api, getToken, onUnauthorized } = setup()
    const created = await api.post('/stores', { body: { name: 'New' } })
    expect(created.name).toBe('New') // the body survived the retry
    expect(seen).toEqual(['Bearer t1', 'Bearer t2'])
    expect(getToken.mock.calls.map((c) => c[0]?.force ?? false)).toEqual([false, true])
    expect(onUnauthorized).not.toHaveBeenCalled()
  })

  it('on a second 401 triggers the login once, does not loop and throws the 401', async () => {
    let calls = 0
    server.use(http.get(url('/stores/:id'), () => (calls++, new HttpResponse(null, { status: 401 }))))
    const { api, onUnauthorized } = setup()
    const error = await api.get('/stores/{id}', { params: { path: { id: 's1' } } }).catch((e: unknown) => e)
    expect(hasStatus(error, 401)).toBe(true)
    expect(calls).toBe(2)
    expect(onUnauthorized).toHaveBeenCalledTimes(1)
  })

  it('propagates token errors without calling the API', async () => {
    const failure = new Error('auth down')
    const client = createApiClient({ getToken: () => Promise.reject(failure), onUnauthorized: vi.fn() })
    await expect(client.get('/stores')).rejects.toBe(failure)
  })
})

describe('unauthorized handling failures', () => {
  it('still throws the 401 ApiError when onUnauthorized fails', async () => {
    server.use(http.get(url('/stores/:id'), () => new HttpResponse(null, { status: 401 })))
    const client = createApiClient({
      getToken: async () => 't',
      onUnauthorized: () => {
        throw new Error('redirect failed')
      },
    })
    const error = await client.get('/stores/{id}', { params: { path: { id: 's1' } } }).catch((e: unknown) => e)
    expect(hasStatus(error, 401)).toBe(true)
  })
})

describe('ProblemDetail parsing', () => {
  const get = (api: ReturnType<typeof setup>['api']) => api.get('/stores/{id}', { params: { path: { id: 's1' } } }).catch((e: unknown) => e)

  it('parses a 400 with field errors', async () => {
    server.use(
      http.get(url('/stores/:id'), () =>
        problem(
          { title: 'Validation failed', status: 400, detail: 'bad', errors: [{ field: 'name', code: 'Blank', message: 'must not be blank' }] },
          400,
        ),
      ),
    )
    const error = await get(setup().api)
    expect(isApiError(error)).toBe(true)
    expect(error).toMatchObject({ status: 400, title: 'Validation failed', detail: 'bad', isProblem: true })
    expect((error as ApiError).errors).toEqual([{ field: 'name', code: 'Blank', message: 'must not be blank' }])
    expect((error as ApiError).code).toBeUndefined()
  })

  it('parses a 404', async () => {
    server.use(http.get(url('/stores/:id'), () => problem({ title: 'Not Found', status: 404, detail: 'Store s1 not found' }, 404)))
    expect(await get(setup().api)).toMatchObject({ status: 404, title: 'Not Found', isProblem: true, extras: {} })
  })

  it('parses a 409 with code and extra root fields', async () => {
    server.use(
      http.get(url('/stores/:id'), () =>
        problem({ title: 'Conflict', status: 409, code: 'SHIFT_OVERLAP', conflictingShiftId: 'x1', dayOfWeek: 2, opensAt: '09:00', closesAt: '21:00' }, 409),
      ),
    )
    const error = await get(setup().api)
    expect(hasCode(error, 'SHIFT_OVERLAP')).toBe(true)
    expect(hasCode(error, 'OTHER')).toBe(false)
    expect((error as ApiError).extras).toEqual({ conflictingShiftId: 'x1', dayOfWeek: 2, opensAt: '09:00', closesAt: '21:00' })
  })

  it('parses a problem+json content type with a charset parameter', async () => {
    server.use(
      http.get(url('/stores/:id'), () =>
        HttpResponse.json({ title: 'Conflict', status: 409, code: 'WEEK_CLOSED' }, { status: 409, headers: { 'Content-Type': 'application/problem+json; charset=utf-8' } }),
      ),
    )
    expect(await get(setup().api)).toMatchObject({ status: 409, code: 'WEEK_CLOSED', isProblem: true })
  })

  it('ignores malformed items in errors[]', async () => {
    server.use(
      http.get(url('/stores/:id'), () =>
        problem({ status: 400, errors: [{ field: 'name', code: 'Blank', message: 'x' }, null, 'oops', { field: 3, code: 'Size' }, { field: 'a', code: 'Min' }] }, 400),
      ),
    )
    const error = (await get(setup().api)) as ApiError
    expect(error.errors).toEqual([
      { field: 'name', code: 'Blank', message: 'x' },
      { field: 'a', code: 'Min', message: '' },
    ])
  })

  it.each([412, 428])('parses a %i', async (status) => {
    server.use(http.get(url('/stores/:id'), () => problem({ title: 'Precondition', status }, status)))
    expect(await get(setup().api)).toMatchObject({ status, isProblem: true })
  })

  it('turns a non-JSON 5xx into an ApiError that is not a problem', async () => {
    server.use(http.get(url('/stores/:id'), () => new HttpResponse('<html>Bad gateway</html>', { status: 502, headers: { 'Content-Type': 'text/html' } })))
    const error = await get(setup().api)
    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({ status: 502, isProblem: false, code: undefined, extras: {} })
  })

  it('turns a network failure into a NetworkError', async () => {
    server.use(http.get(url('/stores/:id'), () => HttpResponse.error()))
    const error = await get(setup().api)
    expect(error).toBeInstanceOf(NetworkError)
    expect(isApiError(error)).toBe(false)
  })
})

describe('versioned writes', () => {
  it('sends If-Match as a plain integer', async () => {
    let header: string | null = null
    server.use(
      http.put(url('/stores/:id'), ({ request }) => {
        header = request.headers.get('If-Match')
        return HttpResponse.json({ ...STORE, version: 4 })
      }),
    )
    const updated = await setup().api.put('/stores/{id}', {
      params: { path: { id: 's1' }, header: ifMatch(3) },
      body: { name: 'Downtown' },
    })
    expect(header).toBe('3')
    expect(updated.version).toBe(4)
  })

  it('sends If-Match on DELETE and resolves on 204', async () => {
    let header: string | null = null
    server.use(
      http.delete(url('/stores/:id'), ({ request }) => {
        header = request.headers.get('If-Match')
        return new HttpResponse(null, { status: 204 })
      }),
    )
    await expect(setup().api.delete('/stores/{id}', { params: { path: { id: 's1' }, header: ifMatch(0) } })).resolves.toBeUndefined()
    expect(header).toBe('0')
  })

  it('rejects invalid versions', () => {
    expect(() => ifMatch(-1)).toThrow(RangeError)
    expect(() => ifMatch(1.5)).toThrow(RangeError)
    expect(ifMatch(7)).toEqual({ 'If-Match': 7 })
  })
})
