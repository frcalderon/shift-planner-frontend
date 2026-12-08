import { describe, expect, it } from 'vitest'
import { parseSignedHoursInput, validateAdjustmentForm } from './validation'

const check = (hours: string, reason = 'Because') => validateAdjustmentForm({ hours, reason })

describe('parseSignedHoursInput', () => {
  it.each([
    ['2.5', 2.5],
    ['+2.5', 2.5],
    ['-1,25', -1.25],
    ['−3', -3],
    [' 0 ', 0],
    ['-0', 0],
  ])('parses %j as %j', (text, expected) => {
    expect(parseSignedHoursInput(text)).toBe(expected)
  })

  it.each(['', '-', '+', 'abc', '1e3', '--1', '1 2'])('rejects %j', (text) => {
    expect(parseSignedHoursInput(text)).toBeNull()
  })
})

describe('validateAdjustmentForm', () => {
  it('accepts positive and negative hours and trims the reason', () => {
    expect(check('2.50', '  Extra  ').request).toEqual({ hours: 2.5, reason: 'Extra' })
    expect(check('-1,25').request).toEqual({ hours: -1.25, reason: 'Because' })
  })

  it('accepts the limits', () => {
    expect(check('9999.99').request?.hours).toBe(9999.99)
    expect(check('-9999.99').request?.hours).toBe(-9999.99)
    expect(check('0.01').request?.hours).toBe(0.01)
  })

  it('rejects empty, non numeric, zero, more than 2 decimals and out of range hours', () => {
    expect(check('').errors.hours).toBe('Hours are required.')
    expect(check('abc').errors.hours).toMatch(/Enter a number/)
    expect(check('0').errors.hours).toBe('Hours cannot be zero.')
    expect(check('-0.00').errors.hours).toBe('Hours cannot be zero.')
    expect(check('1.234').errors.hours).toBe('Use at most 2 decimal places.')
    expect(check('-0.001').errors.hours).toBe('Use at most 2 decimal places.')
    expect(check('10000').errors.hours).toMatch(/between -9999.99 and 9999.99/)
    expect(check('-10000').errors.hours).toMatch(/between/)
    expect(check('9999.995').errors.hours).toBe('Use at most 2 decimal places.')
    expect(check('10000').request).toBeUndefined()
  })

  it('requires a non blank reason of at most 500 characters', () => {
    expect(check('1', '').errors.reason).toBe('Reason is required.')
    expect(check('1', '   ').errors.reason).toBe('Reason is required.')
    expect(check('1', 'x'.repeat(500)).request).toBeDefined()
    expect(check('1', 'x'.repeat(501)).errors.reason).toMatch(/at most 500/)
  })
})
