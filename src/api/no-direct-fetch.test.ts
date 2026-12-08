import { describe, expect, it } from 'vitest'

const sources = import.meta.glob<string>(['/src/**/*.{ts,tsx}', '!/src/api/**', '!/src/test/**'], {
  query: '?raw',
  import: 'default',
  eager: true,
})

// Backs up the oxlint `no-restricted-globals` rule: only src/api (and test helpers) may touch fetch.
describe('network access', () => {
  it('only src/api calls fetch directly', () => {
    expect(Object.keys(sources).length).toBeGreaterThan(10) // the glob really found the code
    const offenders = Object.entries(sources)
      .filter(([, code]) => /(^|[^\w.])(globalThis\.|window\.)?fetch\s*\(/.test(code))
      .map(([file]) => file)
    expect(offenders).toEqual([])
  })
})
