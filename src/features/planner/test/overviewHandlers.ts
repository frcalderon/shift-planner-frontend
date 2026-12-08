import { http, HttpResponse } from 'msw'
import { config } from '../../../config'
import { isValidIsoWeek } from '../../../domain/isoWeek'
import type { FakeWeekDb } from './fakeWeekDb'

const url = (path: string) => `${config.apiBaseUrl}${path}`

export const problem = (body: object, status: number) =>
  HttpResponse.json(body, { status, headers: { 'Content-Type': 'application/problem+json' } })

/** MSW handlers for the stores list (the store selector) and the week overview, backed by a `FakeWeekDb`. */
export function overviewHandlers(db: FakeWeekDb) {
  return [
    http.get(url('/stores'), () =>
      HttpResponse.json({
        content: db.stores,
        page: { number: 0, size: 100, totalElements: db.stores.length, totalPages: 1 },
      }),
    ),
    http.get(url('/stores/:storeId/weeks/:year/:week'), ({ params }) => {
      const storeId = String(params.storeId)
      const year = Number(params.year)
      const week = Number(params.week)
      if (!isValidIsoWeek(year, week)) {
        return problem(
          { title: 'Bad Request', status: 400, errors: [{ field: 'week', code: 'InvalidIsoWeek', message: 'invalid' }] },
          400,
        )
      }
      if (!db.hasStore(storeId)) return problem({ title: 'Not Found', status: 404, code: 'STORE_NOT_FOUND' }, 404)
      return HttpResponse.json(db.overview(storeId, year, week))
    }),
  ]
}
