import {
  clipToStore,
  clipShiftsToStore,
  planShiftMerge,
  validateDayHours,
  validateShift,
  type MergePlan,
} from '../domain/shifts'
import type { AppState, DayHours, DayOfWeek, Worker, Shift, WeeklyHours } from '../domain/types'

export type Action =
  | { type: 'SET_DAY_HOURS'; day: DayOfWeek; opens: number; closes: number }
  | { type: 'TOGGLE_DAY_CLOSED'; day: DayOfWeek }
  | { type: 'ADD_WORKER'; name: string; contractHours?: number }
  | { type: 'RENAME_WORKER'; id: string; name: string }
  | { type: 'DELETE_WORKER'; id: string }
  | { type: 'ADD_SHIFT'; assignmentId: string; day: DayOfWeek; start: number; end: number }
  | { type: 'MOVE_SHIFT'; id: string; start: number; end: number }
  | { type: 'RESIZE_SHIFT'; id: string; start: number; end: number }
  | { type: 'DELETE_SHIFT'; id: string }
  | { type: 'RESET_SHIFTS' }
  | { type: 'LOAD_STATE'; state: AppState }

const COLOR_PALETTE = [
  '#ef4444', // red
  '#f97316', // orange
  '#eab308', // yellow
  '#22c55e', // green
  '#06b6d4', // cyan
  '#3b82f6', // blue
  '#8b5cf6', // violet
  '#ec4899', // pink
]

function colorForIndex(index: number): string {
  return COLOR_PALETTE[index % COLOR_PALETTE.length]
}

function generateId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID()
  return `id-${Date.now()}-${Math.random().toString(16).slice(2)}`
}

const DEFAULT_STORE_HOURS = { closed: false, opens: 570, closes: 1260 } as const // 09:30–21:00

export const INITIAL_HOURS: WeeklyHours = {
  1: { ...DEFAULT_STORE_HOURS },
  2: { ...DEFAULT_STORE_HOURS },
  3: { ...DEFAULT_STORE_HOURS },
  4: { ...DEFAULT_STORE_HOURS },
  5: { ...DEFAULT_STORE_HOURS },
  6: { closed: false, opens: 600, closes: 1200 }, // Saturday 10:00–20:00
  7: { closed: true }, // Sunday closed
}

export const INITIAL_STATE: AppState = {
  version: 2,
  granularityMin: 15,
  store: INITIAL_HOURS,
  workers: [],
  shifts: [],
}

/**
 * Applies a merge plan: the survivor takes the merged range, absorbed shifts
 * are dropped. A `null` survivor means the candidate becomes a new shift.
 */
function applyMerge(
  shifts: Shift[],
  plan: MergePlan,
  create: () => Shift,
): Shift[] {
  const { survivorId, range, absorbedIds } = plan
  if (survivorId === null) return [...shifts, { ...create(), ...range }]
  return shifts
    .filter((shift) => !absorbedIds.includes(shift.id))
    .map((shift) => (shift.id === survivorId ? { ...shift, ...range } : shift))
}

function sameAssignmentDay(shifts: Shift[], assignmentId: string, day: DayOfWeek): Shift[] {
  return shifts.filter((shift) => shift.assignmentId === assignmentId && shift.day === day)
}

export function reducer(state: AppState, action: Action): AppState {
  switch (action.type) {
    case 'SET_DAY_HOURS': {
      if (state.store[action.day].closed) return state
      const updated: DayHours = { closed: false, opens: action.opens, closes: action.closes }
      if (!validateDayHours(updated)) return state
      const store: WeeklyHours = { ...state.store, [action.day]: updated }
      const { shifts } = clipShiftsToStore(state.shifts, store)
      return { ...state, store, shifts }
    }

    case 'TOGGLE_DAY_CLOSED': {
      const currentDay = state.store[action.day]
      const nextDay: DayHours = currentDay.closed ? { ...DEFAULT_STORE_HOURS } : { closed: true }
      const store: WeeklyHours = { ...state.store, [action.day]: nextDay }
      const { shifts } = clipShiftsToStore(state.shifts, store)
      return { ...state, store, shifts }
    }

    case 'ADD_WORKER': {
      const name = action.name.trim()
      if (!name) return state
      const worker: Worker = {
        id: generateId(),
        name,
        color: colorForIndex(state.workers.length),
        contractHours: action.contractHours,
      }
      return { ...state, workers: [...state.workers, worker] }
    }

    case 'RENAME_WORKER': {
      const name = action.name.trim()
      if (!name) return state
      return {
        ...state,
        workers: state.workers.map((worker) =>
          worker.id === action.id ? { ...worker, name } : worker,
        ),
      }
    }

    case 'DELETE_WORKER': {
      return {
        ...state,
        workers: state.workers.filter((worker) => worker.id !== action.id),
        shifts: state.shifts.filter((shift) => shift.assignmentId !== action.id),
      }
    }

    case 'ADD_SHIFT': {
      if (!validateShift(action)) return state
      const clipped = clipToStore(action, state.store[action.day])
      if (!clipped) return state
      const plan = planShiftMerge(
        sameAssignmentDay(state.shifts, action.assignmentId, action.day),
        clipped,
      )
      const shifts = applyMerge(state.shifts, plan, () => ({
        id: generateId(),
        assignmentId: action.assignmentId,
        day: action.day,
        version: 0,
        ...clipped,
      }))
      return { ...state, shifts }
    }

    case 'MOVE_SHIFT':
    case 'RESIZE_SHIFT': {
      const existing = state.shifts.find((shift) => shift.id === action.id)
      if (!existing) return state
      if (!validateShift(action)) return state
      const clipped = clipToStore(action, state.store[existing.day])
      if (!clipped) return state
      const plan = planShiftMerge(
        sameAssignmentDay(state.shifts, existing.assignmentId, existing.day),
        { id: existing.id, ...clipped },
      )
      return { ...state, shifts: applyMerge(state.shifts, plan, () => existing) }
    }

    case 'DELETE_SHIFT': {
      return { ...state, shifts: state.shifts.filter((shift) => shift.id !== action.id) }
    }

    case 'RESET_SHIFTS': {
      return { ...state, shifts: [] }
    }

    case 'LOAD_STATE': {
      return action.state
    }

    default:
      return state
  }
}
