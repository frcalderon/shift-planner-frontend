import { QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, screen, waitFor } from '@testing-library/react'
import { http } from 'msw'
import { describe, expect, it, vi } from 'vitest'
import { api } from '../../../api/client'
import { STALE_VERSION_MESSAGE } from '../../../api/errorMessages'
import { createQueryClient } from '../../../app/queryClient'
import { config } from '../../../config'
import type { EditIntent } from '../../../domain/editIntent'
import type { EditPlanResult } from '../../../domain/editPlan'
import type { DayOfWeek, Shift } from '../../../domain/types'
import { server } from '../../../test/server'
import { ToastProvider } from '../../../ui/toast'
import { useWeekPlan } from '../useWeekPlan'
import { FakeWeekDb } from '../test/fakeWeekDb'
import { ANA, BEN, OPEN_ALL_WEEK_DAYS, defaultAssignments, makeAssignment, makeShift, makeStore } from '../test/fixtures'
import { overviewHandlers, problem } from '../test/overviewHandlers'
import { StrictShiftBackend, type FakeWeekEntry } from '../test/shiftHandlers'
import { SHIFT_GONE_MESSAGE } from './shiftErrors'
import { useShiftEdits } from './useShiftEdits'

vi.mock('../../../auth/keycloak', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../auth/keycloak')>()),
  getAccessToken: async () => 'test-token',
}))

const WEEK = { year: 2026, week: 50 }
const create = (start: number, end: number, day: DayOfWeek = 1, assignmentId = ANA): EditIntent => ({
  kind: 'create',
  assignmentId,
  day,
  range: { start, end },
})
const update = (shiftId: string, start: number, end: number): EditIntent => ({ kind: 'update', shiftId, range: { start, end } })

/**
 * Fixtures (store s1, 2026-W50): Ana has sh1 Mon 09:00–13:00 and sh2 Mon 15:00–19:00; Ben has sh3 Tue 10:00–14:00.
 * All at version 0. `otherStore` adds Ana's assignment in store s2 with the given shifts (cross-store overlaps).
 */
async function setup({ otherStore }: { otherStore?: ReturnType<typeof makeShift>[] } = {}) {
  const db = new FakeWeekDb()
  const s1: FakeWeekEntry = { storeId: 's1', ...WEEK, plan: { assignments: defaultAssignments(), days: OPEN_ALL_WEEK_DAYS } }
  const weeks = [s1]
  if (otherStore) {
    db.stores.push(makeStore({ id: 's2', name: 'Centro' }))
    weeks.push({
      storeId: 's2',
      ...WEEK,
      plan: { assignments: [makeAssignment({ id: 'a9', employeeId: 'e1', employeeName: 'Ana Lopez', shifts: otherStore })] },
    })
  }
  const backend = new StrictShiftBackend(db, weeks)
  server.use(...overviewHandlers(db), ...backend.handlers())

  const notify = vi.fn()
  const client = createQueryClient(notify)
  const { result } = renderHook(() => ({ plan: useWeekPlan('s1', WEEK), edits: useShiftEdits('s1', WEEK) }), {
    wrapper: ({ children }) => (
      <ToastProvider>
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      </ToastProvider>
    ),
  })
  await waitFor(() => expect(result.current.plan.isSuccess).toBe(true))

  const shifts = () => result.current.plan.data!.shifts
  const anaMonday = () => shifts().filter((s) => s.assignmentId === ANA && s.day === 1).sort((a, b) => a.start - b.start)
  const edit = (intent: EditIntent) => {
    let planned: EditPlanResult | undefined
    act(() => void (planned = result.current.edits.edit(intent)))
    return planned!
  }
  const settled = () => waitFor(() => expect(client.isMutating()).toBe(0))
  return { db, backend, client, notify, result, s1, shifts, anaMonday, edit, settled }
}

const range = (shift: Shift) => [shift.id, shift.start, shift.end, shift.version]

describe('useShiftEdits', () => {
  it('merges by DELETEing the absorbed shift before PUTting the survivor, and keeps the versions', async () => {
    const { backend, anaMonday, edit, settled, db } = await setup()
    // Painting 13:00–15:00 bridges sh1 and sh2.
    const release = backend.hold()
    const planned = edit(create(780, 900))
    expect(planned.status).toBe('ok')
    // Optimistic: merged before the server answers.
    await waitFor(() => expect(anaMonday().map(range)).toEqual([['sh1', 540, 1140, 0]]))

    release()
    await settled()
    // The strict backend would answer 409 SHIFT_OVERLAP to a PUT sent before the DELETE.
    expect(backend.writes()).toEqual(['DELETE sh2 @0 → 204', 'PUT sh1 @0 → 200'])
    expect(anaMonday().map(range)).toEqual([['sh1', 540, 1140, 1]])
    // Refetched once after the edit; the cache equals the server.
    expect(db.overviewRequests).toHaveLength(2)
    expect(backend.shiftsOf('s1').filter((s) => s.assignmentId === ANA)).toEqual([
      expect.objectContaining({ id: 'sh1', startTime: '09:00', endTime: '19:00', version: 1 }),
    ])
  })

  it('sends the version from the previous response in the next If-Match', async () => {
    const { backend, edit, settled, anaMonday } = await setup()
    edit(update('sh1', 540, 720))
    await settled()
    edit(update('sh1', 540, 660))
    await settled()
    expect(backend.writes()).toEqual(['PUT sh1 @0 → 200', 'PUT sh1 @1 → 200'])
    expect(anaMonday()[0]).toMatchObject({ id: 'sh1', start: 540, end: 660, version: 2 })
  })

  it('shows a created shift at once under a tmp- id, locked while in flight, then under its server id', async () => {
    const { backend, result, shifts, edit, settled } = await setup()
    const release = backend.hold()
    edit(create(600, 720, 3))

    await waitFor(() => expect(shifts().some((s) => s.id.startsWith('tmp-'))).toBe(true))
    const temp = shifts().find((s) => s.id.startsWith('tmp-'))!
    expect(temp).toMatchObject({ assignmentId: ANA, day: 3, start: 600, end: 720, version: -1 })
    expect(result.current.edits.pendingShiftIds).toEqual(new Set([temp.id]))
    expect(result.current.edits.isSaving).toBe(true)
    // A second edit touching the pending shift is refused without any request.
    expect(edit(create(720, 780, 3))).toEqual({ status: 'rejected', reason: 'PENDING' })

    release()
    await settled()
    expect(backend.writes()).toEqual(['POST → 201'])
    expect(shifts().filter((s) => s.day === 3)).toEqual([
      { id: 'srv-1', assignmentId: ANA, day: 3, start: 600, end: 720, version: 0 },
    ])
    expect(result.current.edits.pendingShiftIds.size).toBe(0)
  })

  it('removes a deleted shift and sends its version', async () => {
    const { backend, edit, settled, anaMonday } = await setup()
    edit({ kind: 'delete', shiftId: 'sh2' })
    await waitFor(() => expect(anaMonday().map((s) => s.id)).toEqual(['sh1']))
    await settled()
    expect(backend.writes()).toEqual(['DELETE sh2 @0 → 204'])
    expect(anaMonday().map((s) => s.id)).toEqual(['sh1'])
  })

  it('sends nothing for a no-op or a rejected intent', async () => {
    const { backend, edit, db } = await setup()
    expect(edit(update('sh1', 540, 780))).toEqual({ status: 'noop' })
    expect(edit(create(600, 660, 7))).toMatchObject({ status: 'rejected' }) // Sunday is closed
    expect(backend.log).toEqual([])
    expect(db.overviewRequests).toHaveLength(1)
  })

  it('rolls back and refetches when the first request fails', async () => {
    const { anaMonday, edit, settled, db } = await setup()
    let fail = () => {}
    const failing = new Promise<void>((resolve) => (fail = resolve))
    server.use(
      http.put(`${config.apiBaseUrl}/shifts/:id`, async () => {
        await failing
        return problem({ title: 'Boom', status: 500 }, 500)
      }, { once: true }),
    )
    edit(update('sh1', 600, 780))
    await waitFor(() => expect(anaMonday()[0]).toMatchObject({ start: 600, end: 780 }))
    fail()

    await settled()
    expect(anaMonday().map(range)).toEqual([
      ['sh1', 540, 780, 0],
      ['sh2', 900, 1140, 0],
    ])
    expect(db.overviewRequests).toHaveLength(2)
    expect(await screen.findByText('Something went wrong. Please try again.')).toBeInTheDocument()
  })

  it('on a partial failure (DELETE done, PUT refused by a cross-store overlap) refetches the real state and explains it', async () => {
    // Ana also works in store s2 on Monday 13:30–14:30: the merged 09:00–19:00 range overlaps it.
    const { backend, anaMonday, edit, settled } = await setup({
      otherStore: [makeShift({ id: 'x1', assignmentId: 'a9', dayOfWeek: 1, startTime: '13:30', endTime: '14:30' })],
    })
    edit(create(780, 900))
    await settled()

    expect(backend.writes()).toEqual(['DELETE sh2 @0 → 204', 'PUT sh1 @0 → 409'])
    expect(backend.log.some((line) => line.startsWith('GET'))).toBe(false) // the 409 carries the details: no GET /shifts/{id}
    // sh2 is gone on the server and the refetch shows it: no stale block is left on the grid.
    expect(anaMonday().map(range)).toEqual([['sh1', 540, 780, 0]])
    expect(
      await screen.findByText('Ana Lopez already has a shift on Monday 13:30–14:30 in Centro.'),
    ).toBeInTheDocument()
  })

  it('snaps a created shift back on a cross-store overlap', async () => {
    const { shifts, edit, settled } = await setup({
      otherStore: [makeShift({ id: 'x1', assignmentId: 'a9', dayOfWeek: 3, startTime: '10:00', endTime: '14:00' })],
    })
    edit(create(720, 840, 3))
    await settled()
    expect(shifts().filter((s) => s.day === 3)).toEqual([])
    expect(
      await screen.findByText('Ana Lopez already has a shift on Wednesday 10:00–14:00 in Centro.'),
    ).toBeInTheDocument()
  })

  it('says "in another store" when the conflicting store is hidden from the user', async () => {
    const { backend, edit, settled } = await setup({
      otherStore: [makeShift({ id: 'x1', assignmentId: 'a9', dayOfWeek: 3, startTime: '10:00', endTime: '14:00' })],
    })
    backend.hiddenStoreIds.add('s2')
    edit(create(720, 840, 3))
    await settled()
    expect(await screen.findByText('Ana Lopez already has a shift on Wednesday 10:00–14:00 in another store.')).toBeInTheDocument()
    expect(backend.log.some((line) => line.startsWith('GET'))).toBe(false)
  })

  it('says "in this store" when the conflicting shift is in the same store', async () => {
    const { edit, settled } = await setup()
    // The backend reports a conflict in the store being edited (a shift the client does not know about).
    server.use(
      http.post(`${config.apiBaseUrl}/shifts`, () =>
        problem(
          {
            title: 'Conflict',
            status: 409,
            code: 'SHIFT_OVERLAP',
            conflictingShiftId: 'z9',
            conflictingDayOfWeek: 3,
            conflictingStartTime: '10:00',
            conflictingEndTime: '14:00',
            conflictingStoreHidden: false,
            conflictingStoreId: 's1',
            conflictingStoreName: 'Downtown',
          },
          409,
        ),
      ),
    )
    edit(create(720, 840, 3))
    await settled()
    expect(await screen.findByText('Ana Lopez already has a shift on Wednesday 10:00–14:00 in this store.')).toBeInTheDocument()
  })

  it('falls back to GET /shifts/{id} when the 409 has no conflicting details (older backend)', async () => {
    const { backend, edit, settled } = await setup({
      otherStore: [makeShift({ id: 'x1', assignmentId: 'a9', dayOfWeek: 3, startTime: '10:00', endTime: '14:00' })],
    })
    backend.legacyOverlap = true
    edit(create(720, 840, 3))
    await settled()
    expect(await screen.findByText('Ana Lopez already has a shift on Wednesday 10:00–14:00 (possibly in another store).')).toBeInTheDocument()
    expect(backend.log).toContain('GET x1 → 200')
  })

  it('continues after a 404 on an absorbed DELETE', async () => {
    const { backend, anaMonday, edit, settled } = await setup()
    backend.remove('sh2')
    edit(create(780, 900))
    await settled()
    expect(backend.writes()).toEqual(['DELETE sh2 @0 → 404', 'PUT sh1 @0 → 200'])
    expect(anaMonday().map(range)).toEqual([['sh1', 540, 1140, 1]])
  })

  it('a 404 on the PUT says the shift no longer exists and refetches', async () => {
    const { backend, anaMonday, edit, settled } = await setup()
    backend.remove('sh1')
    edit(update('sh1', 540, 600))
    await settled()
    expect(anaMonday().map((s) => s.id)).toEqual(['sh2'])
    expect(await screen.findByText(SHIFT_GONE_MESSAGE)).toBeInTheDocument()
  })

  it('a 412 gets the generic stale-version handling and a refetch with the new version', async () => {
    const { backend, notify, anaMonday, edit, settled } = await setup()
    backend.bumpVersion('sh1') // another session changed it
    edit(update('sh1', 540, 600))
    await settled()

    expect(backend.writes()).toEqual(['PUT sh1 @0 → 412'])
    expect(notify).toHaveBeenCalledWith(expect.objectContaining({ kind: 'error', message: STALE_VERSION_MESSAGE }))
    await waitFor(() => expect(anaMonday()[0]).toMatchObject({ id: 'sh1', start: 540, end: 780, version: 1 }))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument() // no second, shift-specific toast
  })

  it('explains SHIFT_OUTSIDE_STORE_HOURS with the server opening hours', async () => {
    const { s1, anaMonday, edit, settled } = await setup()
    // The opening hours changed on the server after the page loaded.
    s1.plan.days = OPEN_ALL_WEEK_DAYS.map((d) => (d.dayOfWeek === 1 ? { ...d, opensAt: '10:00', closesAt: '20:00' } : d))
    edit(update('sh2', 900, 1260))
    await settled()
    expect(
      await screen.findByText('The shift is outside the store opening hours on Monday (10:00–20:00).'),
    ).toBeInTheDocument()
    expect(anaMonday().find((s) => s.id === 'sh2')).toMatchObject({ start: 900, end: 1140 })
  })

  it('explains STORE_CLOSED', async () => {
    const { s1, shifts, edit, settled } = await setup()
    s1.plan.days = OPEN_ALL_WEEK_DAYS.map((d) => (d.dayOfWeek === 4 ? { dayOfWeek: 4, closed: true, opensAt: null, closesAt: null } : d))
    edit(create(600, 660, 4))
    await settled()
    expect(await screen.findByText('The store is closed on Thursday.')).toBeInTheDocument()
    expect(shifts().filter((s) => s.day === 4)).toEqual([])
  })

  it('explains WEEK_CLOSED and the refetch makes the week read-only', async () => {
    const { s1, result, anaMonday, edit, settled } = await setup()
    s1.plan.closed = true
    edit({ kind: 'delete', shiftId: 'sh1' })
    await settled()
    expect(await screen.findByText('This week is closed and can no longer be changed.')).toBeInTheDocument()
    expect(anaMonday().map((s) => s.id)).toEqual(['sh1', 'sh2'])
    expect(result.current.plan.data!.closed).toBe(true)
    expect(edit({ kind: 'delete', shiftId: 'sh1' })).toEqual({ status: 'rejected', reason: 'WEEK_CLOSED' })
  })

  it('runs edits of different shifts concurrently and refetches once, after the last one settles', async () => {
    const { backend, result, shifts, edit, settled, db } = await setup()
    const release = backend.hold()
    edit(update('sh1', 540, 720))
    edit(update('sh3', 600, 900)) // Ben, Tuesday
    await waitFor(() => expect(result.current.edits.pendingShiftIds).toEqual(new Set(['sh1', 'sh3'])))
    await waitFor(() => expect(shifts().find((s) => s.id === 'sh3')).toMatchObject({ start: 600, end: 900 }))

    release()
    await settled()
    expect(backend.writes()).toEqual(['PUT sh1 @0 → 200', 'PUT sh3 @0 → 200'])
    expect(db.overviewRequests).toHaveLength(2)
    expect(shifts().find((s) => s.id === 'sh1')).toMatchObject({ end: 720, version: 1 })
    expect(shifts().find((s) => s.id === 'sh3')).toMatchObject({ end: 900, version: 1 })
    expect(result.current.edits.pendingShiftIds.size).toBe(0)
  })

  it('a failing edit rolls back only its own shifts while another edit is in flight', async () => {
    const { backend, shifts, edit, settled, db } = await setup()
    let fail = () => {}
    const failing = new Promise<void>((resolve) => (fail = resolve))
    server.use(
      http.put(`${config.apiBaseUrl}/shifts/sh3`, async () => {
        await failing
        return problem({ title: 'Boom', status: 500 }, 500)
      }, { once: true }),
    )
    const release = backend.hold()
    edit(update('sh1', 540, 720))
    edit(update('sh3', 600, 900))
    await waitFor(() => expect(shifts().find((s) => s.id === 'sh3')).toMatchObject({ start: 600, end: 900 }))

    fail() // Ben's edit fails while Ana's is still held
    expect(await screen.findByText('Something went wrong. Please try again.')).toBeInTheDocument()
    expect(shifts().find((s) => s.id === 'sh3')).toMatchObject({ start: 600, end: 840 })
    // Ana's edit is still pending and still shown; no refetch yet that would overwrite it.
    expect(shifts().find((s) => s.id === 'sh1')).toMatchObject({ start: 540, end: 720 })
    expect(db.overviewRequests).toHaveLength(1)

    release()
    await settled()
    expect(db.overviewRequests).toHaveLength(2)
    expect(shifts().find((s) => s.id === 'sh1')).toMatchObject({ end: 720, version: 1 })
    expect(shifts().find((s) => s.id === 'sh3')).toMatchObject({ start: 600, end: 840, version: 0 })
  })

  it('never absorbs another employee', async () => {
    const { backend, edit, settled } = await setup()
    edit(create(600, 780, 2, ANA)) // overlaps Ben's sh3 on Tuesday
    await settled()
    expect(backend.writes()).toEqual(['POST → 201'])
    expect(backend.shiftsOf('s1').filter((s) => s.assignmentId === BEN)).toHaveLength(1)
  })

  describe('while another edit is in flight (no refetch yet)', () => {
    /** Holds Ben's PUT of sh3 until the returned function is called; then it fails (it only has to stay pending). */
    function holdBensEdit() {
      let release = () => {}
      const released = new Promise<void>((resolve) => (release = resolve))
      server.use(
        http.put(`${config.apiBaseUrl}/shifts/sh3`, async () => {
          await released
          return problem({ title: 'Boom', status: 500 }, 500)
        }, { once: true }),
      )
      return release
    }

    it('a partial failure does not bring back the shift already deleted on the server (no ghost block)', async () => {
      const { backend, anaMonday, edit, settled, db } = await setup({
        otherStore: [makeShift({ id: 'x1', assignmentId: 'a9', dayOfWeek: 1, startTime: '13:30', endTime: '14:30' })],
      })
      const release = holdBensEdit()
      edit(update('sh3', 600, 900))
      edit(create(780, 900)) // DELETE sh2 succeeds, PUT sh1 09:00–19:00 gets 409 (store s2)

      await waitFor(() => expect(backend.writes()).toEqual(['DELETE sh2 @0 → 204', 'PUT sh1 @0 → 409']))
      expect(await screen.findByText(/Ana Lopez already has a shift on Monday 13:30–14:30/)).toBeInTheDocument()
      // Rolled back before any refetch: sh1 is back to 09:00–13:00 and sh2 stays gone, as on the server.
      expect(anaMonday().map(range)).toEqual([['sh1', 540, 780, 0]])
      expect(db.overviewRequests).toHaveLength(1)

      release()
      await settled()
      expect(db.overviewRequests).toHaveLength(2)
      expect(anaMonday().map(range)).toEqual([['sh1', 540, 780, 0]])
    })

    it('a 412 waits for the last pending edit before refetching the week', async () => {
      const { backend, notify, anaMonday, edit, settled, db } = await setup()
      backend.bumpVersion('sh1')
      const release = holdBensEdit()
      edit(update('sh3', 600, 900))
      edit(update('sh1', 540, 600))

      await waitFor(() => expect(notify).toHaveBeenCalledWith(expect.objectContaining({ message: STALE_VERSION_MESSAGE })))
      expect(backend.writes()).toEqual(['PUT sh1 @0 → 412'])
      expect(db.overviewRequests).toHaveLength(1)

      release()
      await settled()
      expect(db.overviewRequests).toHaveLength(2)
      expect(anaMonday()[0]).toMatchObject({ id: 'sh1', start: 540, end: 780, version: 1 })
    })
  })
})

describe('the strict fake backend', () => {
  it('needs If-Match on writes (428)', async () => {
    const db = new FakeWeekDb()
    const backend = new StrictShiftBackend(db, [{ storeId: 's1', ...WEEK, plan: { assignments: defaultAssignments() } }])
    server.use(...backend.handlers())
    // Bypasses `ifMatch`, which the typed client otherwise requires.
    const { response } = await api.raw.DELETE('/shifts/{id}', { params: { path: { id: 'sh1' } } } as never)
    expect(response.status).toBe(428)
    expect(backend.writes()).toEqual(['DELETE sh1 @- → 428'])
  })
})
