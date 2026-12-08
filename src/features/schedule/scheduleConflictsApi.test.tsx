import { http, HttpResponse } from 'msw'
import { describe, expect, it, vi } from 'vitest'
import { config } from '../../config'
import { server } from '../../test/server'
import { resolveShifts } from './scheduleConflictsApi'

vi.mock('../../auth/keycloak', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../auth/keycloak')>()),
  getAccessToken: async () => 'test-token',
}))

const wire = (id: string) => ({
  id, assignmentId: 'a1', dayOfWeek: 2, startTime: '10:00', endTime: '12:30', version: 3,
  createdAt: '', createdBy: '', updatedAt: '', updatedBy: '',
})

describe('resolveShifts', () => {
  it('reads every shift, keeps the input order and maps failures to null', async () => {
    server.use(
      http.get(`${config.apiBaseUrl}/shifts/:id`, ({ params }) =>
        params.id === 'bad'
          ? HttpResponse.json({ title: 'Not Found', status: 404 }, { status: 404, headers: { 'Content-Type': 'application/problem+json' } })
          : HttpResponse.json(wire(String(params.id))),
      ),
    )
    const result = await resolveShifts(['s1', 'bad', 's3'])
    expect(result.map((item) => item.id)).toEqual(['s1', 'bad', 's3'])
    expect(result[0].shift).toMatchObject({ id: 's1', day: 2, start: 600, end: 750 })
    expect(result[1].shift).toBeNull()
    expect(result[2].shift?.id).toBe('s3')
  })

  it('never runs more lookups at once than the limit', async () => {
    let active = 0
    let peak = 0
    server.use(
      http.get(`${config.apiBaseUrl}/shifts/:id`, async ({ params }) => {
        active++
        peak = Math.max(peak, active)
        await new Promise((resolve) => setTimeout(resolve, 5))
        active--
        return HttpResponse.json(wire(String(params.id)))
      }),
    )
    const ids = Array.from({ length: 12 }, (_, index) => `s${index}`)
    const result = await resolveShifts(ids, 3)
    expect(result.every((item) => item.shift)).toBe(true)
    expect(peak).toBeGreaterThan(1)
    expect(peak).toBeLessThanOrEqual(3)
  })

  it('returns an empty list without requests', async () => {
    expect(await resolveShifts([])).toEqual([])
  })
})
