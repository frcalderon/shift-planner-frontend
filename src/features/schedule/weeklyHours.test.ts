import { describe, expect, it } from 'vitest'
import {
  allClosed,
  fieldPath,
  isAllClosed,
  setDayClosed,
  toWeeklyHours,
  unplacedServerErrors,
  validateDayDraft,
  validateWeeklyHours,
  weeklyHoursEqual,
  type WeeklyHoursDraft,
} from './weeklyHours'

const open = (opens: number | null, closes: number | null) => ({ closed: false as const, opens, closes })

describe('validateDayDraft', () => {
  it('accepts a closed day and a valid open day', () => {
    expect(validateDayDraft({ closed: true })).toEqual({})
    expect(validateDayDraft(open(570, 1260))).toEqual({})
    expect(validateDayDraft(open(0, 1425))).toEqual({})
  })

  it('requires both times on an open day', () => {
    expect(validateDayDraft(open(null, null))).toEqual({
      opensAt: 'Enter an opening time.',
      closesAt: 'Enter a closing time.',
    })
  })

  it('rejects times off the 15-minute grid', () => {
    expect(validateDayDraft(open(547, 1260)).opensAt).toBe('Use 15-minute steps.')
    expect(validateDayDraft(open(540, 1262)).closesAt).toBe('Use 15-minute steps.')
  })

  it('requires opens < closes', () => {
    expect(validateDayDraft(open(600, 600)).closesAt).toBe('The closing time must be after the opening time.')
    expect(validateDayDraft(open(600, 540)).closesAt).toBe('The closing time must be after the opening time.')
  })

  it('rejects closing after 23:45', () => {
    expect(validateDayDraft(open(600, 1440)).closesAt).toBe('The latest closing time is 23:45.')
  })
})

describe('weekly drafts', () => {
  const week: WeeklyHoursDraft = { ...allClosed(), 1: open(570, 1260), 3: open(600, 540) }

  it('collects errors by day, leaving valid days out', () => {
    expect(validateWeeklyHours(week)).toEqual({ 3: { closesAt: 'The closing time must be after the opening time.' } })
  })

  it('returns the domain hours only when valid', () => {
    expect(toWeeklyHours(week)).toBeNull()
    const valid = { ...week, 3: open(600, 705) }
    expect(toWeeklyHours(valid)).toEqual({ ...allClosed(), 1: { closed: false, opens: 570, closes: 1260 }, 3: { closed: false, opens: 600, closes: 705 } })
  })

  it('compares drafts and detects an all-closed week', () => {
    expect(weeklyHoursEqual(week, { ...week })).toBe(true)
    expect(weeklyHoursEqual(week, { ...week, 1: open(570, 1275) })).toBe(false)
    expect(weeklyHoursEqual(week, { ...week, 1: { closed: true } })).toBe(false)
    expect(isAllClosed(allClosed())).toBe(true)
    expect(isAllClosed(week)).toBe(false)
  })

  it('drops the times when closing and starts at 09:00-17:00 when opening', () => {
    expect(setDayClosed(open(570, 1260), true)).toEqual({ closed: true })
    expect(setDayClosed({ closed: true }, false)).toEqual(open(540, 1020))
    expect(setDayClosed(open(570, 1260), false)).toEqual(open(570, 1260))
  })

  it('uses the backend field paths (Monday is days[0])', () => {
    expect(fieldPath(1, 'opensAt')).toBe('days[0].opensAt')
    expect(fieldPath(3, 'closesAt')).toBe('days[2].closesAt')
  })
})

describe('unplacedServerErrors', () => {
  it('keeps only the messages the editor cannot place on a row', () => {
    expect(
      unplacedServerErrors({
        'days[0]': 'row',
        'days[6].opensAt': 'field',
        'days[2].closesAt': 'field',
        days: 'Seven days are required.',
        'days[7].opensAt': 'No such day.',
      }),
    ).toEqual(['Seven days are required.', 'No such day.'])
  })
})
