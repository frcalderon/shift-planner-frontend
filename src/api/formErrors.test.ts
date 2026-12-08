import { describe, expect, it } from 'vitest'
import { ApiError } from './errors'
import { applyServerErrors, formatFieldPath, parseFieldPath } from './formErrors'

describe('field paths', () => {
  it('parses simple, nested and indexed paths', () => {
    expect(parseFieldPath('name')).toEqual(['name'])
    expect(parseFieldPath('days[0].opensAt')).toEqual(['days', 0, 'opensAt'])
    expect(parseFieldPath('a.b[12][3].c')).toEqual(['a', 'b', 12, 3, 'c'])
  })

  it('round-trips through formatFieldPath', () => {
    for (const path of ['name', 'days[0].opensAt', 'a.b[12][3].c']) {
      expect(formatFieldPath(parseFieldPath(path))).toBe(path)
    }
  })
})

describe('applyServerErrors', () => {
  const validation = new ApiError({
    status: 400,
    errors: [
      { field: 'name', code: 'Blank', message: 'x' },
      { field: 'days[0].opensAt', code: 'InvalidTimeFormat', message: 'y' },
      { field: 'name', code: 'Size', message: 'z' },
    ],
  })

  it('reports each field once with the mapped message', () => {
    const set: Record<string, string> = {}
    const applied = applyServerErrors(validation, (path, message) => (set[path] = message))
    expect(applied).toEqual(['name', 'days[0].opensAt'])
    expect(set.name).toBe('This field cannot be blank.')
    expect(set['days[0].opensAt']).toBe('Use the time format HH:mm.')
  })

  it('ignores anything that is not a validation problem', () => {
    const set: string[] = []
    const record = (path: string) => set.push(path)
    expect(applyServerErrors(new ApiError({ status: 409, code: 'WEEK_CLOSED' }), record)).toEqual([])
    expect(applyServerErrors(new ApiError({ status: 400 }), record)).toEqual([])
    expect(applyServerErrors(new Error('x'), record)).toEqual([])
    expect(set).toEqual([])
  })
})
