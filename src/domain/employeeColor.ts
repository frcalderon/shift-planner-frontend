// Employees have no color in the API: the UI derives a stable one from the id, so the same employee looks the
// same on every screen and every session.

/**
 * Tailwind 700-level hues: each has a contrast of at least 4.5:1 against white, so white text on top is readable,
 * and they are spread around the color wheel to tell neighbours apart.
 */
export const EMPLOYEE_COLORS = [
  '#b91c1c', // red
  '#c2410c', // orange
  '#a16207', // yellow
  '#4d7c0f', // lime
  '#15803d', // green
  '#0f766e', // teal
  '#0e7490', // cyan
  '#1d4ed8', // blue
  '#4338ca', // indigo
  '#6d28d9', // violet
  '#a21caf', // fuchsia
  '#be123c', // rose
] as const

/** 32-bit FNV-1a hash of a string. */
function hash(text: string): number {
  let value = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    value ^= text.charCodeAt(i)
    value = Math.imul(value, 0x01000193)
  }
  return value >>> 0
}

/** Stable display color (hex) for an employee id. */
export function employeeColor(employeeId: string): string {
  return EMPLOYEE_COLORS[hash(employeeId) % EMPLOYEE_COLORS.length]
}
