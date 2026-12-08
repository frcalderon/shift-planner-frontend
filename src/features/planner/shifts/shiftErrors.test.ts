import { http, HttpResponse } from 'msw'
import { describe, expect, it, vi } from 'vitest'
import { CONNECTION_MESSAGE, GENERIC_MESSAGE, STALE_VERSION_MESSAGE } from '../../../api/errorMessages'
import { ApiError, NetworkError } from '../../../api/errors'
import { config } from '../../../config'
import { server } from '../../../test/server'
import { makeShift } from '../test/fixtures'
import { describeShiftError, SHIFT_GONE_MESSAGE, shiftErrorMessage } from './shiftErrors'

vi.mock('../../../auth/keycloak', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../auth/keycloak')>()),
  getAccessToken: async () => 'test-token',
}))

const conflict = (code: string, extras: Record<string, unknown> = {}) => new ApiError({ status: 409, code, extras, isProblem: true })
const overlap = conflict('SHIFT_OVERLAP', { conflictingShiftId: 'x1' })

describe('shiftErrorMessage', () => {
  it('explains a closed store day', () => {
    expect(shiftErrorMessage(conflict('STORE_CLOSED', { dayOfWeek: 7 }))).toBe('The store is closed on Sunday.')
  })

  it('shows the opening hours of SHIFT_OUTSIDE_STORE_HOURS', () => {
    const error = conflict('SHIFT_OUTSIDE_STORE_HOURS', { dayOfWeek: 2, opensAt: '10:00', closesAt: '14:00' })
    expect(shiftErrorMessage(error)).toBe('The shift is outside the store opening hours on Tuesday (10:00–14:00).')
  })

  it('names the employee, day and times of the conflicting shift, possibly in another store', () => {
    const conflictingShift = { id: 'x1', assignmentId: 'other', day: 2 as const, start: 600, end: 840, version: 0 }
    expect(shiftErrorMessage(overlap, { employeeName: 'Ana Lopez', conflictingShift })).toBe(
      'Ana Lopez already has a shift on Tuesday 10:00–14:00 (possibly in another store).',
    )
  })

  it('falls back to a generic overlap message without the conflicting shift or the employee', () => {
    expect(shiftErrorMessage(overlap)).toBe('This employee already has an overlapping shift (possibly in another store).')
  })

  it('maps a closed week, a missing shift, a stale version and other failures', () => {
    expect(shiftErrorMessage(conflict('WEEK_CLOSED'))).toBe('This week is closed and can no longer be changed.')
    expect(shiftErrorMessage(new ApiError({ status: 404 }))).toBe(SHIFT_GONE_MESSAGE)
    expect(shiftErrorMessage(new ApiError({ status: 412 }))).toBe(STALE_VERSION_MESSAGE)
    expect(shiftErrorMessage(new ApiError({ status: 500 }))).toBe(GENERIC_MESSAGE)
    expect(shiftErrorMessage(new NetworkError())).toBe(CONNECTION_MESSAGE)
  })

  it('never uses the server message', () => {
    const error = new ApiError({ status: 409, code: 'SHIFT_OVERLAP', title: 'Conflict', detail: 'server text' })
    expect(shiftErrorMessage(error)).not.toContain('server text')
  })
})

describe('describeShiftError', () => {
  it('reads the conflicting shift (GET /shifts/{id}) to describe an overlap', async () => {
    const requested: string[] = []
    server.use(
      http.get(`${config.apiBaseUrl}/shifts/:id`, ({ params }) => {
        requested.push(String(params.id))
        return HttpResponse.json(makeShift({ id: 'x1', assignmentId: 'other', dayOfWeek: 2, startTime: '10:00', endTime: '14:00' }))
      }),
    )
    expect(await describeShiftError(overlap, { employeeName: 'Ana Lopez' })).toBe(
      'Ana Lopez already has a shift on Tuesday 10:00–14:00 (possibly in another store).',
    )
    expect(requested).toEqual(['x1'])
  })

  it('stays generic when the conflicting shift cannot be read', async () => {
    server.use(http.get(`${config.apiBaseUrl}/shifts/:id`, () => HttpResponse.json({ title: 'Not Found', status: 404 }, { status: 404 })))
    expect(await describeShiftError(overlap, { employeeName: 'Ana Lopez' })).toBe(
      'Ana Lopez already has an overlapping shift (possibly in another store).',
    )
  })

  it('does not fetch anything for other errors', async () => {
    // No handler is registered: any request would fail the test (onUnhandledRequest: 'error').
    expect(await describeShiftError(conflict('STORE_CLOSED', { dayOfWeek: 1 }))).toBe('The store is closed on Monday.')
  })
})
