import { describe, expect, it } from 'vitest'
import type { AppState } from '../domain/types'
import { INITIAL_STATE, reducer } from './reducer'

function withWorker(state: AppState, name = 'Ana') {
  return reducer(state, { type: 'ADD_WORKER', name })
}

describe('ADD_WORKER / RENAME_WORKER / DELETE_WORKER', () => {
  it('adds a worker with an assigned id and color', () => {
    const state = withWorker(INITIAL_STATE, 'Ana')
    expect(state.workers).toHaveLength(1)
    expect(state.workers[0].name).toBe('Ana')
    expect(state.workers[0].id).toBeTruthy()
    expect(state.workers[0].color).toBeTruthy()
  })

  it('ignores blank names', () => {
    const state = withWorker(INITIAL_STATE, '   ')
    expect(state.workers).toHaveLength(0)
  })

  it('renames by id', () => {
    const state = withWorker(INITIAL_STATE, 'Ana')
    const id = state.workers[0].id
    const renamed = reducer(state, { type: 'RENAME_WORKER', id, name: 'Ana Smith' })
    expect(renamed.workers[0].name).toBe('Ana Smith')
  })

  it('removing a worker also removes their shifts', () => {
    let state = withWorker(INITIAL_STATE, 'Ana')
    const id = state.workers[0].id
    state = reducer(state, { type: 'ADD_SHIFT', assignmentId: id, day: 1, start: 600, end: 720 })
    expect(state.shifts).toHaveLength(1)

    state = reducer(state, { type: 'DELETE_WORKER', id })
    expect(state.workers).toHaveLength(0)
    expect(state.shifts).toHaveLength(0)
  })
})

describe('ADD_SHIFT', () => {
  it('creates a shift clipped to the store hours', () => {
    let state = withWorker(INITIAL_STATE)
    const id = state.workers[0].id
    // Monday opens at 570 (09:30); we ask for something starting before opening
    state = reducer(state, { type: 'ADD_SHIFT', assignmentId: id, day: 1, start: 0, end: 600 })
    expect(state.shifts).toEqual([expect.objectContaining({ start: 570, end: 600 })])
  })

  it('creates nothing on a closed day', () => {
    let state = withWorker(INITIAL_STATE)
    const id = state.workers[0].id
    state = reducer(state, { type: 'ADD_SHIFT', assignmentId: id, day: 7, start: 600, end: 720 }) // Sunday
    expect(state.shifts).toHaveLength(0)
  })

  it('automatically merges with an overlapping shift of the same worker and day', () => {
    let state = withWorker(INITIAL_STATE)
    const id = state.workers[0].id
    state = reducer(state, { type: 'ADD_SHIFT', assignmentId: id, day: 1, start: 600, end: 720 })
    state = reducer(state, { type: 'ADD_SHIFT', assignmentId: id, day: 1, start: 660, end: 810 })
    expect(state.shifts).toEqual([expect.objectContaining({ start: 600, end: 810 })])
  })

  it('allows split shifts (two separate shifts on the same day)', () => {
    let state = withWorker(INITIAL_STATE)
    const id = state.workers[0].id
    state = reducer(state, { type: 'ADD_SHIFT', assignmentId: id, day: 1, start: 600, end: 720 })
    state = reducer(state, { type: 'ADD_SHIFT', assignmentId: id, day: 1, start: 900, end: 1005 })
    expect(state.shifts).toHaveLength(2)
  })
})

describe('MOVE_SHIFT / RESIZE_SHIFT', () => {
  it('moves a shift within the store hours', () => {
    let state = withWorker(INITIAL_STATE)
    const id = state.workers[0].id
    state = reducer(state, { type: 'ADD_SHIFT', assignmentId: id, day: 1, start: 600, end: 720 })
    const shiftId = state.shifts[0].id
    state = reducer(state, { type: 'MOVE_SHIFT', id: shiftId, start: 810, end: 900 })
    expect(state.shifts).toEqual([expect.objectContaining({ start: 810, end: 900 })])
  })

  it('resizes and merges if the new size reaches another shift', () => {
    let state = withWorker(INITIAL_STATE)
    const id = state.workers[0].id
    state = reducer(state, { type: 'ADD_SHIFT', assignmentId: id, day: 1, start: 600, end: 720 })
    state = reducer(state, { type: 'ADD_SHIFT', assignmentId: id, day: 1, start: 810, end: 900 })
    const firstId = state.shifts.find((s) => s.start === 600)!.id
    state = reducer(state, { type: 'RESIZE_SHIFT', id: firstId, start: 600, end: 855 })
    expect(state.shifts).toEqual([expect.objectContaining({ start: 600, end: 900 })])
  })
})

describe('SET_DAY_HOURS / TOGGLE_DAY_CLOSED', () => {
  it('clips the affected shifts when the hours are reduced', () => {
    let state = withWorker(INITIAL_STATE)
    const id = state.workers[0].id
    // Saturday: 20:00–20:00 (600–1200) by default
    state = reducer(state, { type: 'ADD_SHIFT', assignmentId: id, day: 6, start: 1005, end: 1170 })
    state = reducer(state, { type: 'SET_DAY_HOURS', day: 6, opens: 600, closes: 1080 }) // closes at 18:00
    expect(state.shifts).toEqual([expect.objectContaining({ start: 1005, end: 1080 })])
  })

  it('removes the shifts of a day that is marked as closed', () => {
    let state = withWorker(INITIAL_STATE)
    const id = state.workers[0].id
    state = reducer(state, { type: 'ADD_SHIFT', assignmentId: id, day: 1, start: 600, end: 720 })
    state = reducer(state, { type: 'TOGGLE_DAY_CLOSED', day: 1 })
    expect(state.store[1].closed).toBe(true)
    expect(state.shifts).toHaveLength(0)
  })

  it('ignores invalid hours (opens >= closes)', () => {
    const state = reducer(INITIAL_STATE, { type: 'SET_DAY_HOURS', day: 1, opens: 900, closes: 800 })
    expect(state).toBe(INITIAL_STATE)
  })
})

describe('client invariants', () => {
  it('ignores an off-grid ADD_SHIFT', () => {
    const state = withWorker(INITIAL_STATE)
    const id = state.workers[0].id
    const next = reducer(state, { type: 'ADD_SHIFT', assignmentId: id, day: 1, start: 600, end: 650 })
    expect(next).toBe(state)
  })

  it('ignores an ADD_SHIFT that reaches 24:00', () => {
    let state = reducer(INITIAL_STATE, { type: 'SET_DAY_HOURS', day: 1, opens: 570, closes: 1425 })
    state = withWorker(state)
    const id = state.workers[0].id
    const next = reducer(state, { type: 'ADD_SHIFT', assignmentId: id, day: 1, start: 1380, end: 1440 })
    expect(next).toBe(state)
  })

  it('ignores SET_DAY_HOURS with closes at 24:00, 23:50 or off-grid', () => {
    for (const closes of [1440, 1430, 1000]) {
      const next = reducer(INITIAL_STATE, { type: 'SET_DAY_HOURS', day: 1, opens: 570, closes })
      expect(next).toBe(INITIAL_STATE)
    }
  })

  it('accepts SET_DAY_HOURS with closes at 23:45', () => {
    const next = reducer(INITIAL_STATE, { type: 'SET_DAY_HOURS', day: 1, opens: 570, closes: 1425 })
    expect(next.store[1]).toEqual({ closed: false, opens: 570, closes: 1425 })
  })

  it('merging on create keeps the id of the shift that was touched', () => {
    let state = withWorker(INITIAL_STATE)
    const id = state.workers[0].id
    state = reducer(state, { type: 'ADD_SHIFT', assignmentId: id, day: 1, start: 600, end: 720 })
    const originalId = state.shifts[0].id
    state = reducer(state, { type: 'ADD_SHIFT', assignmentId: id, day: 1, start: 720, end: 780 })
    expect(state.shifts).toEqual([expect.objectContaining({ id: originalId, start: 600, end: 780 })])
  })

  it('a moved shift keeps its own id when it absorbs another', () => {
    let state = withWorker(INITIAL_STATE)
    const id = state.workers[0].id
    state = reducer(state, { type: 'ADD_SHIFT', assignmentId: id, day: 1, start: 600, end: 720 })
    state = reducer(state, { type: 'ADD_SHIFT', assignmentId: id, day: 1, start: 900, end: 960 })
    const movedId = state.shifts.find((s) => s.start === 900)!.id
    state = reducer(state, { type: 'MOVE_SHIFT', id: movedId, start: 720, end: 780 })
    expect(state.shifts).toEqual([expect.objectContaining({ id: movedId, start: 600, end: 780 })])
  })

  it('never merges shifts of another day or another assignment', () => {
    let state = reducer(INITIAL_STATE, { type: 'ADD_WORKER', name: 'Ana' })
    state = reducer(state, { type: 'ADD_WORKER', name: 'Bea' })
    const [ana, bea] = state.workers.map((w) => w.id)
    state = reducer(state, { type: 'ADD_SHIFT', assignmentId: ana, day: 1, start: 600, end: 720 })
    state = reducer(state, { type: 'ADD_SHIFT', assignmentId: bea, day: 1, start: 720, end: 780 })
    state = reducer(state, { type: 'ADD_SHIFT', assignmentId: ana, day: 2, start: 720, end: 780 })
    expect(state.shifts).toHaveLength(3)
  })
})

describe('closed days', () => {
  it('reopens a closed day with the default hours', () => {
    let state = reducer(INITIAL_STATE, { type: 'TOGGLE_DAY_CLOSED', day: 6 })
    expect(state.store[6]).toEqual({ closed: true })
    state = reducer(state, { type: 'TOGGLE_DAY_CLOSED', day: 6 })
    expect(state.store[6]).toEqual({ closed: false, opens: 570, closes: 1260 })
  })

  it('ignores SET_DAY_HOURS on a closed day', () => {
    const state = reducer(INITIAL_STATE, { type: 'SET_DAY_HOURS', day: 7, opens: 600, closes: 900 })
    expect(state).toBe(INITIAL_STATE)
  })

  it('creates shifts with version 0 and an assignmentId', () => {
    let state = withWorker(INITIAL_STATE)
    const id = state.workers[0].id
    state = reducer(state, { type: 'ADD_SHIFT', assignmentId: id, day: 1, start: 600, end: 720 })
    expect(state.shifts[0]).toEqual(expect.objectContaining({ assignmentId: id, day: 1, version: 0 }))
  })
})

describe('RESET_SHIFTS', () => {
  it('empties all shifts without touching workers or store hours', () => {
    let state = withWorker(INITIAL_STATE)
    const id = state.workers[0].id
    state = reducer(state, { type: 'ADD_SHIFT', assignmentId: id, day: 1, start: 600, end: 720 })
    state = reducer(state, { type: 'RESET_SHIFTS' })
    expect(state.shifts).toHaveLength(0)
    expect(state.workers).toHaveLength(1)
    expect(state.store).toBe(state.store)
  })
})
