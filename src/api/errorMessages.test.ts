import { describe, expect, it } from 'vitest'
import { AuthUnavailableError } from '../auth'
import {
  businessErrorMessage,
  BUG_MESSAGE,
  CONNECTION_MESSAGE,
  errorMessage,
  fieldErrorMessage,
  FORBIDDEN_MESSAGE,
  GENERIC_MESSAGE,
  STALE_VERSION_MESSAGE,
} from './errorMessages'
import { ApiError, NetworkError } from './errors'

const FIELD_CODES = [
  'NotNull', 'Size', 'Min', 'Max', 'Blank', 'InvalidCharacter', 'InvalidFormat', 'Scale',
  'InvalidTimeRange', 'InvalidTimeFormat', 'InvalidTimeGranularity', 'InvalidIsoWeek',
]
const BUSINESS_CODES = [
  'STORE_HAS_ASSIGNMENTS', 'STORE_HAS_BALANCE_MOVEMENTS', 'EMPLOYEE_EMAIL_TAKEN', 'EMPLOYEE_HAS_ASSIGNMENTS',
  'EMPLOYEE_HAS_BALANCE_MOVEMENTS', 'EMPLOYEE_ALREADY_ASSIGNED', 'STORE_CLOSED', 'SHIFT_OUTSIDE_STORE_HOURS',
  'SHIFT_OVERLAP', 'WEEK_CLOSED', 'WEEK_ALREADY_CLOSED', 'WEEK_NOT_ENDED', 'WEEK_ALREADY_ENDED', 'WEEK_WITHOUT_ASSIGNMENTS', 'SCHEDULE_CONFLICTS_WITH_SHIFTS',
]

describe('fieldErrorMessage', () => {
  it.each(FIELD_CODES)('has copy for %s that ignores the server text', (code) => {
    const message = fieldErrorMessage({ code, message: 'server text' })
    expect(message).not.toBe('server text')
    expect(message).not.toBe('The value is not valid.')
  })

  it('falls back to the server text, then to a generic message, for unknown codes', () => {
    expect(fieldErrorMessage({ code: 'Weird', message: 'Custom text' })).toBe('Custom text')
    expect(fieldErrorMessage({ code: 'Weird', message: ' ' })).toBe('The value is not valid.')
  })
})

describe('businessErrorMessage', () => {
  it.each(BUSINESS_CODES)('has copy for %s', (code) => {
    expect(businessErrorMessage(code)).toBeTruthy()
  })

  it('returns undefined for an unknown code', () => {
    expect(businessErrorMessage('NOPE')).toBeUndefined()
  })

  it('interpolates extras', () => {
    expect(businessErrorMessage('EMPLOYEE_EMAIL_TAKEN', { email: 'a@b.com' })).toContain('a@b.com')
    expect(businessErrorMessage('STORE_CLOSED', { dayOfWeek: 3 })).toContain('Wednesday')
    const outside = businessErrorMessage('SHIFT_OUTSIDE_STORE_HOURS', { dayOfWeek: 1, opensAt: '09:00', closesAt: '21:00' })
    expect(outside).toContain('Monday')
    expect(outside).toContain('09:00–21:00')
  })

  it('degrades gracefully when extras are missing', () => {
    expect(businessErrorMessage('STORE_CLOSED')).toBe('The store is closed on that day.')
    expect(businessErrorMessage('EMPLOYEE_EMAIL_TAKEN')).toBe('Another employee already uses that email.')
  })
})

describe('errorMessage', () => {
  const api = (status: number, code?: string, extras?: Record<string, unknown>) => new ApiError({ status, code, extras })

  it('maps business codes before the status', () => {
    expect(errorMessage(api(409, 'SHIFT_OVERLAP'))).toBe(businessErrorMessage('SHIFT_OVERLAP'))
  })

  it('maps generic statuses', () => {
    expect(errorMessage(api(403))).toBe(FORBIDDEN_MESSAGE)
    expect(FORBIDDEN_MESSAGE).toBe("You don't have permission to do this.")
    expect(errorMessage(api(412))).toBe(STALE_VERSION_MESSAGE)
    expect(errorMessage(api(428))).toBe(BUG_MESSAGE)
    expect(errorMessage(api(500))).toBe(GENERIC_MESSAGE)
    expect(errorMessage(api(409, 'UNKNOWN_CODE'))).toBe(GENERIC_MESSAGE)
  })

  it('maps connection failures and unknown errors', () => {
    expect(errorMessage(new NetworkError())).toBe(CONNECTION_MESSAGE)
    expect(errorMessage(new AuthUnavailableError())).toBe(CONNECTION_MESSAGE)
    expect(errorMessage(new Error('boom'))).toBe(GENERIC_MESSAGE)
  })
})
