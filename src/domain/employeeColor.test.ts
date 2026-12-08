import { describe, expect, it } from 'vitest'
import { EMPLOYEE_COLORS, employeeColor } from './employeeColor'

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const channel = parseInt(hex.slice(i, i + 2), 16) / 255
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

describe('employeeColor', () => {
  it('is stable for the same id', () => {
    const id = '0198f2d0-3a5c-7e21-8f64-1b7c9d2e4a53'
    expect(employeeColor(id)).toBe(employeeColor(id))
    expect(employeeColor(id)).toBe(employeeColor(String(id)))
  })

  it('always returns a color of the palette', () => {
    for (let i = 0; i < 200; i++) expect(EMPLOYEE_COLORS).toContain(employeeColor(`id-${i}`))
  })

  it('spreads ids over the whole palette without a dominant color', () => {
    const counts = new Map<string, number>()
    const total = 2400
    for (let i = 0; i < total; i++) {
      const color = employeeColor(`0198f2d0-${i.toString(16).padStart(4, '0')}-7e21-8f64-1b7c9d2e4a53`)
      counts.set(color, (counts.get(color) ?? 0) + 1)
    }
    expect(counts.size).toBe(EMPLOYEE_COLORS.length)
    const expected = total / EMPLOYEE_COLORS.length
    for (const count of counts.values()) expect(count).toBeGreaterThan(expected * 0.6)
    for (const count of counts.values()) expect(count).toBeLessThan(expected * 1.4)
  })

  it('has enough contrast against white text (WCAG AA, 4.5:1)', () => {
    for (const color of EMPLOYEE_COLORS) expect(1.05 / (luminance(color) + 0.05)).toBeGreaterThanOrEqual(4.5)
  })
})
