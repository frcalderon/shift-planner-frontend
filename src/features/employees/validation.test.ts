import { describe, expect, it } from 'vitest'
import { validateEmployeeForm } from './validation'

const valid = { name: 'Ana Lopez', email: 'ana@example.com', defaultContractedHours: '37.5' }

describe('validateEmployeeForm', () => {
  it('accepts valid values and trims name and email', () => {
    const { errors, request } = validateEmployeeForm({ name: '  Ana ', email: ' ana@example.com ', defaultContractedHours: '37,5' })
    expect(errors).toEqual({})
    expect(request).toEqual({ name: 'Ana', email: 'ana@example.com', defaultContractedHours: 37.5 })
  })

  it('requires a non-blank name of at most 100 characters', () => {
    expect(validateEmployeeForm({ ...valid, name: '   ' }).errors.name).toBe('Name is required.')
    expect(validateEmployeeForm({ ...valid, name: 'x'.repeat(100) }).request).toBeDefined()
    expect(validateEmployeeForm({ ...valid, name: 'x'.repeat(101) }).errors.name).toBe('Name must be at most 100 characters.')
  })

  it('requires a valid email of at most 254 characters', () => {
    expect(validateEmployeeForm({ ...valid, email: '' }).errors.email).toBe('Email is required.')
    for (const email of ['ana', 'ana@', '@example.com', 'ana@example', 'a na@example.com', 'ana@@example.com']) {
      expect(validateEmployeeForm({ ...valid, email }).errors.email, email).toBe('Enter a valid email address.')
    }
    const long = `${'a'.repeat(250)}@x.co`
    expect(validateEmployeeForm({ ...valid, email: long }).errors.email).toBe('Email must be at most 254 characters.')
    const max = `${'a'.repeat(249)}@x.co`
    expect(max).toHaveLength(254)
    expect(validateEmployeeForm({ ...valid, email: max }).request).toBeDefined()
  })

  it.each([['0', 0], ['168', 168], ['40.25', 40.25], ['0.01', 0.01]])('accepts hours %s', (text, hours) => {
    expect(validateEmployeeForm({ ...valid, defaultContractedHours: text }).request?.defaultContractedHours).toBe(hours)
  })

  it('requires hours', () => {
    expect(validateEmployeeForm({ ...valid, defaultContractedHours: '' }).errors.defaultContractedHours).toBe(
      'Contracted hours are required.',
    )
  })

  it.each(['abc', '-1', '1e2'])('rejects non numeric hours %s', (text) => {
    expect(validateEmployeeForm({ ...valid, defaultContractedHours: text }).errors.defaultContractedHours).toBe(
      'Enter a number, for example 37.5.',
    )
  })

  it.each(['37.123', '0.001', '40.005'])('rejects 3 or more decimals (%s) instead of rounding', (text) => {
    const result = validateEmployeeForm({ ...valid, defaultContractedHours: text })
    expect(result.errors.defaultContractedHours).toBe('Use at most 2 decimal places.')
    expect(result.request).toBeUndefined()
  })

  it.each(['168.01', '169', '1000'])('rejects hours above 168 (%s)', (text) => {
    expect(validateEmployeeForm({ ...valid, defaultContractedHours: text }).errors.defaultContractedHours).toBe(
      'Hours must be between 0 and 168.',
    )
  })

  it('reports every invalid field at once', () => {
    const { errors, request } = validateEmployeeForm({ name: '', email: 'x', defaultContractedHours: '' })
    expect(Object.keys(errors).sort()).toEqual(['defaultContractedHours', 'email', 'name'])
    expect(request).toBeUndefined()
  })
})
