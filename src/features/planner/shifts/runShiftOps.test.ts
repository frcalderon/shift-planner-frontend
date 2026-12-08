import { describe, expect, it, vi } from 'vitest'
import { ApiError } from '../../../api/errors'
import type { ShiftOp } from '../../../domain/editPlan'
import { server } from '../../../test/server'
import { FakeWeekDb } from '../test/fakeWeekDb'
import { ANA, defaultAssignments } from '../test/fixtures'
import { StrictShiftBackend } from '../test/shiftHandlers'
import { runShiftOps } from './runShiftOps'

// The shared `api` asks Keycloak for a token: answer with a fake one.
vi.mock('../../../auth/keycloak', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../auth/keycloak')>()),
  getAccessToken: async () => 'test-token',
}))

// Ana: sh1 Mon 09:00–13:00 and sh2 Mon 15:00–19:00, both at version 0 (fixtures).
function setup() {
  const backend = new StrictShiftBackend(new FakeWeekDb(), [
    { storeId: 's1', year: 2026, week: 50, plan: { assignments: defaultAssignments() } },
  ])
  server.use(...backend.handlers())
  return backend
}

const mergeRange = { start: 540, end: 1140 } // 09:00–19:00
const deleteSh2: ShiftOp = { op: 'delete', id: 'sh2', version: 0 }
const putSh1: ShiftOp = { op: 'put', id: 'sh1', version: 0, day: 1, range: mergeRange }

describe('runShiftOps against the strict fake backend', () => {
  it('DELETE-first then PUT merges two shifts and reports the saved survivor', async () => {
    const backend = setup()
    const onSaved = vi.fn()
    await runShiftOps([deleteSh2, putSh1], { onSaved })

    expect(backend.writes()).toEqual(['DELETE sh2 @0 → 204', 'PUT sh1 @0 → 200'])
    expect(onSaved).toHaveBeenCalledWith(putSh1, expect.objectContaining({ id: 'sh1', start: 540, end: 1140, version: 1 }))
    expect(backend.shiftsOf('s1').filter((s) => s.assignmentId === ANA)).toEqual([
      expect.objectContaining({ id: 'sh1', startTime: '09:00', endTime: '19:00', version: 1 }),
    ])
  })

  it('the wrong order (PUT before DELETE) is rejected with 409 SHIFT_OVERLAP and stops', async () => {
    // Proves the fake backend is strict enough: an implementation that sends the survivor first cannot pass.
    const backend = setup()
    const error = await runShiftOps([putSh1, deleteSh2]).catch((e: unknown) => e)

    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({ status: 409, code: 'SHIFT_OVERLAP', extras: { conflictingShiftId: 'sh2' } })
    expect(backend.writes()).toEqual(['PUT sh1 @0 → 409'])
    expect(backend.shiftsOf('s1').map((s) => s.id)).toEqual(['sh1', 'sh2', 'sh3'])
  })

  it('sends If-Match with the version and fails with 412 on a stale one', async () => {
    const backend = setup()
    backend.bumpVersion('sh1')
    await expect(runShiftOps([{ ...putSh1, range: { start: 540, end: 720 } }])).rejects.toMatchObject({ status: 412 })
    expect(backend.writes()).toEqual(['PUT sh1 @0 → 412'])
  })

  it('POSTs a new shift and reports the server id', async () => {
    const backend = setup()
    const onSaved = vi.fn()
    const post: ShiftOp = { op: 'post', tempId: 'tmp-1', assignmentId: ANA, day: 3, range: { start: 600, end: 720 } }
    await runShiftOps([post], { onSaved })
    expect(backend.writes()).toEqual(['POST → 201'])
    expect(onSaved).toHaveBeenCalledWith(post, { id: 'srv-1', assignmentId: ANA, day: 3, start: 600, end: 720, version: 0 })
  })

  it('treats a 404 on an absorbed DELETE as done and continues', async () => {
    const backend = setup()
    backend.remove('sh2')
    const onDeleted = vi.fn()
    await runShiftOps([deleteSh2, putSh1], { onDeleted })
    expect(backend.writes()).toEqual(['DELETE sh2 @0 → 404', 'PUT sh1 @0 → 200'])
    expect(onDeleted).toHaveBeenCalledWith(deleteSh2)
  })

  it('reports each successful DELETE before a later op fails', async () => {
    setup()
    const onDeleted = vi.fn()
    const outside: ShiftOp = { ...putSh1, range: { start: 540, end: 1320 } } // past 21:00: 409
    await expect(runShiftOps([deleteSh2, outside], { onDeleted })).rejects.toMatchObject({ status: 409 })
    expect(onDeleted).toHaveBeenCalledTimes(1)
    expect(onDeleted).toHaveBeenCalledWith(deleteSh2)
  })

  it('fails on a 404 of the PUT', async () => {
    const backend = setup()
    backend.remove('sh1')
    await expect(runShiftOps([putSh1])).rejects.toMatchObject({ status: 404 })
  })
})
