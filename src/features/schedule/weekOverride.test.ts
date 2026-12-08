import { describe, expect, it } from 'vitest'
import { scheduleBadge } from './weekOverride'

describe('scheduleBadge', () => {
  it('maps the source to a label and a tone', () => {
    expect(scheduleBadge('DEFAULT')).toEqual({ label: 'Default hours', tone: 'neutral' })
    expect(scheduleBadge('OVERRIDE')).toEqual({ label: 'Custom hours (this week)', tone: 'highlight' })
  })
})
