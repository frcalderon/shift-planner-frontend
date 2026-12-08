import { describe, expect, it } from 'vitest'
import type { Employee } from '../../../api/types'
import { defaultHoursText, filterAssignable, validateAssignmentHours } from './picker'

const employee = (id: string, name: string, email: string, defaultContractedHours = 40): Employee => ({
  id,
  name,
  email,
  defaultContractedHours,
  currentBalance: 0,
  version: 0,
  createdAt: '',
  createdBy: '',
  updatedAt: '',
  updatedBy: '',
})

const all = [
  employee('1', 'Ana Lopez', 'ana@example.com', 37.5),
  employee('2', 'Ben Ortiz', 'ben@shop.test'),
  employee('3', 'Carla Diaz', 'carla@example.com'),
]

describe('filterAssignable', () => {
  it('returns everyone, in order, for an empty query', () => {
    expect(filterAssignable(all, [], '').map((e) => e.id)).toEqual(['1', '2', '3'])
    expect(filterAssignable(all, [], '   ').map((e) => e.id)).toEqual(['1', '2', '3'])
  })

  it('excludes the employees already assigned', () => {
    expect(filterAssignable(all, ['1', '3'], '').map((e) => e.id)).toEqual(['2'])
  })

  it('matches name or email, ignoring case and surrounding spaces', () => {
    expect(filterAssignable(all, [], ' ORTIZ ').map((e) => e.id)).toEqual(['2'])
    expect(filterAssignable(all, [], 'example.com').map((e) => e.id)).toEqual(['1', '3'])
  })

  it('combines the exclusion with the query', () => {
    expect(filterAssignable(all, ['1'], 'example').map((e) => e.id)).toEqual(['3'])
    expect(filterAssignable(all, [], 'nobody')).toEqual([])
  })
})

describe('defaultHoursText', () => {
  it('shows the default contracted hours with 2 decimals', () => {
    expect(defaultHoursText(all[0])).toBe('37.50')
    expect(defaultHoursText(all[1])).toBe('40.00')
  })
})

describe('validateAssignmentHours', () => {
  it('accepts numbers with up to 2 decimals, with . or , as separator', () => {
    expect(validateAssignmentHours('37.5', { required: true })).toEqual({ hours: 37.5 })
    expect(validateAssignmentHours('37,25', { required: true })).toEqual({ hours: 37.25 })
    expect(validateAssignmentHours('0', { required: true })).toEqual({ hours: 0 })
  })

  it('allows an empty value only when it is optional', () => {
    expect(validateAssignmentHours('  ', { required: false })).toEqual({})
    expect(validateAssignmentHours('', { required: true }).error).toBeDefined()
  })

  it('rejects text, negatives and more than 2 decimals', () => {
    expect(validateAssignmentHours('abc', { required: false }).error).toBeDefined()
    expect(validateAssignmentHours('-1', { required: false }).error).toBeDefined()
    expect(validateAssignmentHours('1.234', { required: false }).error).toBe('Use at most 2 decimal places.')
  })
})

describe('validateAssignmentHours range', () => {
  it('accepts the 0 and 168 limits', () => {
    expect(validateAssignmentHours('0', { required: true })).toEqual({ hours: 0 })
    expect(validateAssignmentHours('168', { required: true })).toEqual({ hours: 168 })
  })

  it('rejects more than 168 hours', () => {
    expect(validateAssignmentHours('168.25', { required: true })).toEqual({ error: 'Use between 0 and 168 hours.' })
  })
})
