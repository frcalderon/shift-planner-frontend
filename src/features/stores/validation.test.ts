import { describe, expect, it } from 'vitest'
import { ADDRESS_MAX, NAME_MAX, validateStoreForm } from './validation'

describe('validateStoreForm', () => {
  it('builds a request with trimmed values', () => {
    expect(validateStoreForm({ name: '  Downtown ', address: ' 12 Main St ' })).toEqual({
      errors: {},
      request: { name: 'Downtown', address: '12 Main St' },
    })
  })

  it('sends a blank address as null (the address is optional)', () => {
    expect(validateStoreForm({ name: 'Downtown', address: '   ' }).request).toEqual({ name: 'Downtown', address: null })
  })

  it.each(['', '   '])('requires a name (%j)', (name) => {
    const result = validateStoreForm({ name, address: '' })
    expect(result.errors.name).toBe('Name is required.')
    expect(result.request).toBeUndefined()
  })

  it('accepts the maximum lengths and rejects one more', () => {
    expect(validateStoreForm({ name: 'a'.repeat(NAME_MAX), address: 'b'.repeat(ADDRESS_MAX) }).request).toBeDefined()
    const result = validateStoreForm({ name: 'a'.repeat(NAME_MAX + 1), address: 'b'.repeat(ADDRESS_MAX + 1) })
    expect(result.errors).toEqual({
      name: `Name must be at most ${NAME_MAX} characters.`,
      address: `Address must be at most ${ADDRESS_MAX} characters.`,
    })
    expect(result.request).toBeUndefined()
  })

  it('measures the length after trimming', () => {
    expect(validateStoreForm({ name: ` ${'a'.repeat(NAME_MAX)} `, address: '' }).request).toBeDefined()
  })
})
