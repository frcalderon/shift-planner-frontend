import { describe, expect, it } from 'vitest'
import type { DayOfWeek, Shift, WeeklyHours } from '../../domain/types'
import type { PlannerAssignment } from '../../domain/weekPlan'
import { describeOutOfHoursShift, scheduleBadge, shiftsOutsideHours } from './weekOverride'

const open = (opens: number, closes: number) => ({ closed: false as const, opens, closes })
const H = (hours: number, minutes = 0) => hours * 60 + minutes

const schedule: WeeklyHours = {
  1: open(H(9), H(21)),
  2: open(H(9), H(21)),
  3: { closed: true },
  4: open(H(9), H(21)),
  5: open(H(9), H(21)),
  6: open(H(10), H(14, 30)),
  7: { closed: true },
}

const assignments = [
  { id: 'a1', employeeName: 'Ana Lopez' },
  { id: 'a2', employeeName: 'Ben Ortiz' },
] as PlannerAssignment[]

const shift = (id: string, assignmentId: string, day: DayOfWeek, start: number, end: number): Shift => ({
  id,
  assignmentId,
  day,
  start,
  end,
  version: 0,
})

describe('scheduleBadge', () => {
  it('maps the source to a label and a tone', () => {
    expect(scheduleBadge('DEFAULT')).toEqual({ label: 'Default hours', tone: 'neutral' })
    expect(scheduleBadge('OVERRIDE')).toEqual({ label: 'Custom hours (this week)', tone: 'highlight' })
  })
})

describe('shiftsOutsideHours', () => {
  it('is empty when every shift is inside the hours, edges included', () => {
    const shifts = [shift('s1', 'a1', 1, H(9), H(21)), shift('s2', 'a2', 6, H(10), H(14, 30))]
    expect(shiftsOutsideHours({ schedule, shifts, assignments })).toEqual([])
  })

  it('lists shifts that start early, end late or fall on a closed day, ordered by day and start', () => {
    const shifts = [
      shift('s1', 'a1', 4, H(8, 45), H(12)),
      shift('s2', 'a2', 3, H(10), H(12)),
      shift('s3', 'a1', 1, H(18), H(21, 15)),
      shift('s4', 'a1', 1, H(10), H(12)),
      shift('s5', 'a2', 7, H(9), H(10)),
      shift('s6', 'a2', 3, H(9), H(10)),
    ]
    const result = shiftsOutsideHours({ schedule, shifts, assignments })
    expect(result.map((item) => item.shiftId)).toEqual(['s3', 's6', 's2', 's1', 's5'])
    expect(result.map(describeOutOfHoursShift)).toEqual([
      'Ana Lopez, Monday 18:00–21:15',
      'Ben Ortiz, Wednesday 09:00–10:00',
      'Ben Ortiz, Wednesday 10:00–12:00',
      'Ana Lopez, Thursday 08:45–12:00',
      'Ben Ortiz, Sunday 09:00–10:00',
    ])
  })

  it('names an unknown assignment safely', () => {
    const [item] = shiftsOutsideHours({ schedule, shifts: [shift('s1', 'zz', 3, H(9), H(10))], assignments })
    expect(item.employeeName).toBe('Unknown employee')
  })
})
