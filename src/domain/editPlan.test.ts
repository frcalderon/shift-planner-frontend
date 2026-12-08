import { describe, expect, it } from 'vitest'
import type { EditIntent } from '../components/gridTypes'
import { reducer } from '../state/reducer'
import { applyOps, applyPreview, planEdit, UNSAVED_VERSION, type EditPlanResult, type PlannedEdit } from './editPlan'
import { touchesOrOverlaps } from './shifts'
import type { AppState, DayOfWeek, Shift, WeeklyHours } from './types'

const OPEN = { closed: false, opens: 540, closes: 1260 } as const // 09:00–21:00
const SCHEDULE: WeeklyHours = {
  1: OPEN,
  2: OPEN,
  3: OPEN,
  4: OPEN,
  5: OPEN,
  6: { closed: false, opens: 600, closes: 870 }, // 10:00–14:30
  7: { closed: true },
}

const A = 'a1'
const B = 'a2'

function shift(id: string, start: number, end: number, extra: Partial<Shift> = {}): Shift {
  return { id, assignmentId: A, day: 1, start, end, version: 3, ...extra }
}

function plan(shifts: Shift[], extra: { closed?: boolean; schedule?: WeeklyHours } = {}) {
  return { shifts, schedule: extra.schedule ?? SCHEDULE, closed: extra.closed ?? false }
}

const newId = () => 'tmp-new'
const create = (start: number, end: number, day: DayOfWeek = 1, assignmentId = A): EditIntent => ({
  kind: 'create',
  assignmentId,
  day,
  range: { start, end },
})
const update = (shiftId: string, start: number, end: number): EditIntent => ({ kind: 'update', shiftId, range: { start, end } })

function expectOk(result: EditPlanResult): PlannedEdit {
  expect(result.status).toBe('ok')
  return result as PlannedEdit
}

/** No two shifts of the same assignment and day may touch or overlap after an edit. */
function expectNoTouchingShifts(shifts: Shift[]) {
  for (const a of shifts) {
    for (const b of shifts) {
      if (a !== b && a.assignmentId === b.assignmentId && a.day === b.day) expect(touchesOrOverlaps(a, b)).toBe(false)
    }
  }
}

describe('planEdit: create', () => {
  it('creates a lone shift with one POST and a temporary unsaved shift', () => {
    const result = expectOk(planEdit(plan([]), create(600, 720), { newId }))
    expect(result.ops).toEqual([{ op: 'post', tempId: 'tmp-new', assignmentId: A, day: 1, range: { start: 600, end: 720 } }])
    expect(result.next).toEqual([{ id: 'tmp-new', assignmentId: A, day: 1, start: 600, end: 720, version: UNSAVED_VERSION }])
    expect(result.touchedIds).toEqual(['tmp-new'])
    expect(result).toMatchObject({ assignmentId: A, day: 1 })
  })

  it('generates a tmp- id by default', () => {
    const result = expectOk(planEdit(plan([]), create(600, 720)))
    const op = result.ops[0]
    expect(op.op === 'post' && op.tempId).toMatch(/^tmp-[0-9a-f-]{36}$/)
  })

  it('creates a separate shift for a split shift (a gap between the two)', () => {
    const result = expectOk(planEdit(plan([shift('s1', 540, 780)]), create(900, 1080), { newId }))
    expect(result.ops).toEqual([{ op: 'post', tempId: 'tmp-new', assignmentId: A, day: 1, range: { start: 900, end: 1080 } }])
    expect(result.next.map((s) => [s.id, s.start, s.end])).toEqual([
      ['s1', 540, 780],
      ['tmp-new', 900, 1080],
    ])
  })

  it('extends a touching shift with a PUT and no DELETE', () => {
    const result = expectOk(planEdit(plan([shift('s1', 540, 720)]), create(720, 840), { newId }))
    expect(result.ops).toEqual([{ op: 'put', id: 's1', version: 3, day: 1, range: { start: 540, end: 840 } }])
    expect(result.next).toEqual([shift('s1', 540, 840)])
    expect(result.touchedIds).toEqual(['s1'])
  })

  it('extends an overlapping shift backwards', () => {
    const result = expectOk(planEdit(plan([shift('s1', 600, 720)]), create(540, 660), { newId }))
    expect(result.ops).toEqual([{ op: 'put', id: 's1', version: 3, day: 1, range: { start: 540, end: 720 } }])
  })

  it('bridging two shifts DELETEs the later one first, then PUTs the earliest with the merged range', () => {
    const shifts = [shift('late', 900, 1020, { version: 7 }), shift('early', 540, 720, { version: 2 })]
    const result = expectOk(planEdit(plan(shifts), create(720, 900), { newId }))
    expect(result.ops).toEqual([
      { op: 'delete', id: 'late', version: 7 },
      { op: 'put', id: 'early', version: 2, day: 1, range: { start: 540, end: 1020 } },
    ])
    expect(result.next).toEqual([shift('early', 540, 1020, { version: 2 })])
    expect(result.touchedIds).toEqual(['early', 'late'])
  })

  it('swallowing three shifts deletes all but the earliest (in start order) before the PUT', () => {
    const shifts = [shift('c', 960, 1020, { version: 5 }), shift('a', 600, 660, { version: 1 }), shift('b', 720, 780, { version: 4 })]
    const result = expectOk(planEdit(plan(shifts), create(540, 1080), { newId }))
    expect(result.ops).toEqual([
      { op: 'delete', id: 'b', version: 4 },
      { op: 'delete', id: 'c', version: 5 },
      { op: 'put', id: 'a', version: 1, day: 1, range: { start: 540, end: 1080 } },
    ])
    expect(result.next).toEqual([shift('a', 540, 1080, { version: 1 })])
  })

  it('every DELETE comes before the survivor write', () => {
    const shifts = [shift('a', 540, 600), shift('b', 660, 720), shift('c', 780, 840), shift('d', 900, 960)]
    const result = expectOk(planEdit(plan(shifts), create(600, 900), { newId }))
    const kinds = result.ops.map((op) => op.op)
    expect(kinds).toEqual(['delete', 'delete', 'delete', 'put'])
  })

  it('is a no-op when the new range lies inside an existing shift', () => {
    expect(planEdit(plan([shift('s1', 540, 900)]), create(600, 720))).toEqual({ status: 'noop' })
  })

  it('clamps the range to the opening hours before merging', () => {
    const result = expectOk(planEdit(plan([]), create(0, 600), { newId }))
    expect(result.ops).toEqual([{ op: 'post', tempId: 'tmp-new', assignmentId: A, day: 1, range: { start: 540, end: 600 } }])
    const late = expectOk(planEdit(plan([]), create(780, 990, 6), { newId })) // Saturday closes 14:30
    expect(late.ops).toEqual([{ op: 'post', tempId: 'tmp-new', assignmentId: A, day: 6, range: { start: 780, end: 870 } }])
  })

  it('rejects a range completely outside the opening hours', () => {
    expect(planEdit(plan([]), create(900, 960, 6))).toEqual({ status: 'rejected', reason: 'OUTSIDE_HOURS' })
    expect(planEdit(plan([]), create(0, 540))).toEqual({ status: 'rejected', reason: 'OUTSIDE_HOURS' })
  })

  it('rejects a closed day', () => {
    expect(planEdit(plan([]), create(600, 720, 7))).toEqual({ status: 'rejected', reason: 'CLOSED_DAY' })
  })

  it.each([
    ['off the 15-minute grid', 605, 720],
    ['empty', 600, 600],
    ['reversed', 720, 600],
    ['past 23:45', 1380, 1440],
    ['negative', -15, 600],
  ])('rejects a range %s', (_label, start, end) => {
    expect(planEdit(plan([]), create(start, end))).toEqual({ status: 'rejected', reason: 'INVALID_RANGE' })
  })

  it('never absorbs shifts of other assignments or other days', () => {
    const shifts = [shift('ben', 600, 720, { assignmentId: B }), shift('tue', 600, 720, { day: 2 })]
    const result = expectOk(planEdit(plan(shifts), create(600, 720), { newId }))
    expect(result.ops).toEqual([{ op: 'post', tempId: 'tmp-new', assignmentId: A, day: 1, range: { start: 600, end: 720 } }])
    expect(result.next).toHaveLength(3)
  })
})

describe('planEdit: update (move or resize)', () => {
  it('PUTs the moved shift with its version, on the same day', () => {
    const result = expectOk(planEdit(plan([shift('s1', 540, 720, { day: 3 })]), update('s1', 600, 780)))
    expect(result.ops).toEqual([{ op: 'put', id: 's1', version: 3, day: 3, range: { start: 600, end: 780 } }])
    expect(result.next).toEqual([shift('s1', 600, 780, { day: 3 })])
    expect(result).toMatchObject({ assignmentId: A, day: 3, touchedIds: ['s1'] })
  })

  it('a move that absorbs two shifts DELETEs both, then PUTs the moved shift', () => {
    const shifts = [shift('moved', 1080, 1200, { version: 9 }), shift('x', 540, 600, { version: 1 }), shift('y', 660, 720, { version: 2 })]
    const result = expectOk(planEdit(plan(shifts), update('moved', 600, 660)))
    expect(result.ops).toEqual([
      { op: 'delete', id: 'x', version: 1 },
      { op: 'delete', id: 'y', version: 2 },
      { op: 'put', id: 'moved', version: 9, day: 1, range: { start: 540, end: 720 } },
    ])
    expect(result.next).toEqual([shift('moved', 540, 720, { version: 9 })])
    expect(result.touchedIds).toEqual(['moved', 'x', 'y'])
  })

  it('a resize that reaches a neighbour merges it', () => {
    const shifts = [shift('s1', 540, 720), shift('s2', 780, 900, { version: 0 })]
    const result = expectOk(planEdit(plan(shifts), update('s1', 540, 780)))
    expect(result.ops).toEqual([
      { op: 'delete', id: 's2', version: 0 },
      { op: 'put', id: 's1', version: 3, day: 1, range: { start: 540, end: 900 } },
    ])
  })

  it('an unchanged range is a no-op', () => {
    expect(planEdit(plan([shift('s1', 540, 720)]), update('s1', 540, 720))).toEqual({ status: 'noop' })
  })

  it('a move clamped back to its own range is a no-op', () => {
    // Dragged past the opening time: clamped to 09:00–12:00, which is where it already is.
    expect(planEdit(plan([shift('s1', 540, 720)]), update('s1', 480, 720))).toEqual({ status: 'noop' })
  })

  it('clamps a move or resize to the opening hours', () => {
    const result = expectOk(planEdit(plan([shift('s1', 540, 720)]), update('s1', 1140, 1320)))
    expect(result.ops).toEqual([{ op: 'put', id: 's1', version: 3, day: 1, range: { start: 1140, end: 1260 } }])
  })

  it('rejects an unknown shift', () => {
    expect(planEdit(plan([]), update('gone', 540, 600))).toEqual({ status: 'rejected', reason: 'NOT_FOUND' })
  })

  it('rejects a shift on a day that is now closed', () => {
    const shifts = [shift('sun', 600, 720, { day: 7 })]
    expect(planEdit(plan(shifts), update('sun', 600, 780))).toEqual({ status: 'rejected', reason: 'CLOSED_DAY' })
  })

  it('rejects an invalid range', () => {
    expect(planEdit(plan([shift('s1', 540, 720)]), update('s1', 547, 720))).toEqual({ status: 'rejected', reason: 'INVALID_RANGE' })
  })
})

describe('planEdit: delete', () => {
  it('DELETEs the shift with its version', () => {
    const shifts = [shift('s1', 540, 720, { version: 4 }), shift('s2', 900, 960)]
    const result = expectOk(planEdit(plan(shifts), { kind: 'delete', shiftId: 's1' }))
    expect(result.ops).toEqual([{ op: 'delete', id: 's1', version: 4 }])
    expect(result.next).toEqual([shift('s2', 900, 960)])
    expect(result).toMatchObject({ touchedIds: ['s1'], assignmentId: A, day: 1 })
  })

  it('rejects an unknown shift', () => {
    expect(planEdit(plan([]), { kind: 'delete', shiftId: 'gone' })).toEqual({ status: 'rejected', reason: 'NOT_FOUND' })
  })
})

describe('planEdit: locking and closed weeks', () => {
  const shifts = [shift('s1', 540, 720), shift('s2', 900, 960), shift('ben', 540, 720, { assignmentId: B })]
  const pendingIds = new Set(['s2'])

  it('rejects an edit whose survivor is pending', () => {
    expect(planEdit(plan(shifts), update('s2', 900, 1020), { pendingIds })).toEqual({ status: 'rejected', reason: 'PENDING' })
    expect(planEdit(plan(shifts), { kind: 'delete', shiftId: 's2' }, { pendingIds })).toEqual({ status: 'rejected', reason: 'PENDING' })
  })

  it('rejects an edit that would absorb a pending shift', () => {
    expect(planEdit(plan(shifts), update('s1', 540, 900), { pendingIds })).toEqual({ status: 'rejected', reason: 'PENDING' })
    expect(planEdit(plan(shifts), create(840, 900), { pendingIds })).toEqual({ status: 'rejected', reason: 'PENDING' })
  })

  it('treats an unsaved (temporary) shift as pending', () => {
    const withTemp = [...shifts, shift('tmp-1', 1080, 1140, { version: UNSAVED_VERSION })]
    expect(planEdit(plan(withTemp), create(1140, 1200))).toEqual({ status: 'rejected', reason: 'PENDING' })
    expect(planEdit(plan(withTemp), { kind: 'delete', shiftId: 'tmp-1' })).toEqual({ status: 'rejected', reason: 'PENDING' })
  })

  it('allows edits that do not touch pending shifts', () => {
    expect(planEdit(plan(shifts), update('s1', 540, 780), { pendingIds }).status).toBe('ok')
    expect(planEdit(plan(shifts), update('ben', 540, 900), { pendingIds }).status).toBe('ok')
  })

  it('rejects everything on a closed week', () => {
    const closed = plan(shifts, { closed: true })
    expect(planEdit(closed, create(1080, 1140))).toEqual({ status: 'rejected', reason: 'WEEK_CLOSED' })
    expect(planEdit(closed, update('s1', 540, 600))).toEqual({ status: 'rejected', reason: 'WEEK_CLOSED' })
    expect(planEdit(closed, { kind: 'delete', shiftId: 's1' })).toEqual({ status: 'rejected', reason: 'WEEK_CLOSED' })
  })
})

describe('planEdit: invariants', () => {
  it('leaves no touching or overlapping shifts of an assignment and day, and next equals applyOps', () => {
    const shifts = [
      shift('a', 540, 600),
      shift('b', 660, 720),
      shift('c', 780, 840),
      shift('d', 900, 960),
      shift('ben', 600, 900, { assignmentId: B }),
    ]
    const intents: EditIntent[] = [
      create(600, 660),
      create(570, 930),
      create(840, 900),
      create(1020, 1080),
      update('a', 600, 780),
      update('d', 540, 555),
      update('b', 840, 900),
      { kind: 'delete', shiftId: 'c' },
    ]
    for (const intent of intents) {
      const result = expectOk(planEdit(plan(shifts), intent, { newId }))
      expectNoTouchingShifts(result.next)
      expect(result.next).toEqual(applyOps(shifts, result.ops))
      expect(result.next.filter((s) => s.assignmentId === B)).toEqual([shifts[4]])
      // A move or resize never changes the day.
      for (const op of result.ops) if (op.op !== 'delete') expect(op.day).toBe(1)
    }
  })
})

describe('parity with the MVP reducer', () => {
  // Shifts are compared without ids or versions: the reducer generates random ids.
  const strip = (shifts: Shift[]) =>
    shifts.map(({ assignmentId, day, start, end }) => ({ assignmentId, day, start, end })).sort((x, y) => x.day - y.day || x.start - y.start)

  it('produces the same shifts as the local reducer for the same sequence of edits', () => {
    let state: AppState = { version: 2, granularityMin: 15, store: SCHEDULE, workers: [], shifts: [] }
    let shifts: Shift[] = []
    let counter = 0
    const steps: ((current: Shift[]) => EditIntent)[] = [
      () => create(540, 720),
      () => create(900, 1080),
      () => create(0, 600, 2),
      () => create(720, 900), // bridges the two Monday shifts
      () => create(600, 720, 1, B),
      (current) => update(current.find((s) => s.day === 2)!.id, 1200, 1425), // clamped to 21:00
      () => create(600, 660, 6),
      () => create(840, 870, 6),
      (current) => update(current.find((s) => s.day === 6 && s.start === 840)!.id, 660, 690), // touches the 10:00 one
      (current) => ({ kind: 'delete', shiftId: current.find((s) => s.assignmentId === B)!.id }),
    ]

    for (const step of steps) {
      // Each list has its own ids, so each step finds its target in each list.
      const result = planEdit({ shifts, schedule: SCHEDULE, closed: false }, step(shifts), { newId: () => `tmp-${++counter}` })
      if (result.status === 'ok') shifts = result.next.map((s) => ({ ...s, version: 0 }))
      state = reducer(state, toAction(step(state.shifts)))
      expect(strip(shifts)).toEqual(strip(state.shifts))
    }
    expect(strip(shifts)).toEqual([
      { assignmentId: A, day: 1, start: 540, end: 1080 },
      { assignmentId: A, day: 2, start: 1200, end: 1260 },
      { assignmentId: A, day: 6, start: 600, end: 690 },
    ])
  })

  function toAction(intent: EditIntent) {
    if (intent.kind === 'create') {
      return { type: 'ADD_SHIFT' as const, assignmentId: intent.assignmentId, day: intent.day, ...intent.range }
    }
    return intent.kind === 'update'
      ? { type: 'MOVE_SHIFT' as const, id: intent.shiftId, ...intent.range }
      : { type: 'DELETE_SHIFT' as const, id: intent.shiftId }
  }
})

describe('applyPreview', () => {
  const shifts = [shift('s1', 540, 720), shift('s2', 780, 900)]

  it('returns the shifts unchanged without a preview', () => {
    expect(applyPreview(plan(shifts), null)).toBe(shifts)
  })

  it('shows a painted range merged with its neighbours', () => {
    const next = applyPreview(plan(shifts), { assignmentId: A, day: 1, range: { start: 720, end: 780 } })
    expect(next.map((s) => [s.start, s.end])).toEqual([[540, 900]])
  })

  it('shows a moved shift at its new place', () => {
    const next = applyPreview(plan(shifts), { assignmentId: A, day: 1, shiftId: 's2', range: { start: 960, end: 1080 } })
    expect(next).toEqual([shift('s1', 540, 720), shift('s2', 960, 1080)])
  })

  it('ignores a preview that would be rejected', () => {
    expect(applyPreview(plan(shifts), { assignmentId: A, day: 7, range: { start: 600, end: 660 } })).toBe(shifts)
  })
})
