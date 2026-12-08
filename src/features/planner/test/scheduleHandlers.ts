import { http, HttpResponse } from 'msw'
import type { DayHours } from '../../../api/types'
import { config } from '../../../config'
import { isValidIsoWeek } from '../../../domain/isoWeek'
import type { FakeWeekDb } from './fakeWeekDb'
import { problem } from './overviewHandlers'

const url = (path: string) => `${config.apiBaseUrl}${path}`

/** A request received by a schedule write handler. */
export type ScheduleRequestLog = { method: 'PUT' | 'DELETE'; path: string; body?: { days: DayHours[] } }

/**
 * MSW handlers for the week override writes (`PUT` / `DELETE …/schedules/{year}/{week}`) backed by a `FakeWeekDb`:
 * 409 `WEEK_CLOSED` on a closed week, 404 when deleting a week without override. `log` collects the requests.
 */
export function scheduleHandlers(db: FakeWeekDb, log: ScheduleRequestLog[] = []) {
  const check = (storeId: string, year: number, week: number) => {
    if (!isValidIsoWeek(year, week) || !db.hasStore(storeId)) return problem({ title: 'Not Found', status: 404 }, 404)
    if (db.isClosed(storeId, year, week)) return problem({ title: 'Conflict', status: 409, code: 'WEEK_CLOSED' }, 409)
    return undefined
  }
  return [
    http.put(url('/stores/:storeId/schedules/:year/:week'), async ({ params, request }) => {
      const storeId = String(params.storeId)
      const year = Number(params.year)
      const week = Number(params.week)
      const body = (await request.json()) as { days: DayHours[] }
      log.push({ method: 'PUT', path: new URL(request.url).pathname, body })
      const failure = check(storeId, year, week)
      if (failure) return failure
      db.setOverride(storeId, year, week, body.days)
      return HttpResponse.json({ year, week, days: body.days })
    }),
    http.delete(url('/stores/:storeId/schedules/:year/:week'), ({ params, request }) => {
      const storeId = String(params.storeId)
      const year = Number(params.year)
      const week = Number(params.week)
      log.push({ method: 'DELETE', path: new URL(request.url).pathname })
      const failure = check(storeId, year, week)
      if (failure) return failure
      if (!db.clearOverride(storeId, year, week)) return problem({ title: 'Not Found', status: 404 }, 404)
      return new HttpResponse(null, { status: 204 })
    }),
  ]
}
