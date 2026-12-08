import { http, HttpResponse } from 'msw'
import { config } from '../../../config'
import { isValidIsoWeek } from '../../../domain/isoWeek'
import type { FakeWeekDb } from './fakeWeekDb'
import { problem } from './overviewHandlers'

const url = (path: string) => `${config.apiBaseUrl}${path}`

/** A request received by a write handler. */
export type AssignmentRequestLog = { method: 'POST' | 'PUT' | 'DELETE'; path: string; ifMatch: string | null; body?: unknown }

const BAD_HOURS = {
  title: 'Bad Request',
  status: 400,
  errors: [{ field: 'contractedHours', code: 'DecimalMax', message: 'invalid' }],
}

/**
 * MSW handlers for the employee picker (`GET /employees`, paged) and the assignment writes, backed by a
 * `FakeWeekDb`. Writes check `If-Match` like the real API: 428 without it, 412 when stale, 409 `WEEK_CLOSED`
 * before the version. `log` collects the requests received.
 */
export function assignmentHandlers(db: FakeWeekDb, log: AssignmentRequestLog[] = []) {
  return [
    http.get(url('/employees'), ({ request }) => {
      const params = new URL(request.url).searchParams
      const page = Number(params.get('page') ?? 0)
      const size = Number(params.get('size') ?? 20)
      const content = db.employees.slice(page * size, (page + 1) * size)
      return HttpResponse.json({
        content,
        page: { number: page, size, totalElements: db.employees.length, totalPages: Math.max(1, Math.ceil(db.employees.length / size)) },
      })
    }),
    http.post(url('/stores/:storeId/weeks/:year/:week/assignments'), async ({ params, request }) => {
      const storeId = String(params.storeId)
      const year = Number(params.year)
      const week = Number(params.week)
      const body = (await request.json()) as { employeeId: string; contractedHours?: number }
      log.push({ method: 'POST', path: new URL(request.url).pathname, ifMatch: null, body })
      if (!isValidIsoWeek(year, week) || !db.hasStore(storeId)) return problem({ title: 'Not Found', status: 404 }, 404)
      if (db.isClosed(storeId, year, week)) return problem({ title: 'Conflict', status: 409, code: 'WEEK_CLOSED' }, 409)
      if (body.contractedHours !== undefined && body.contractedHours > 168) return problem(BAD_HOURS, 400)
      const employee = db.employees.find((candidate) => candidate.id === body.employeeId)
      if (!employee) return problem({ title: 'Not Found', status: 404, code: 'EMPLOYEE_NOT_FOUND' }, 404)
      const assignment = db.assignEmployee(storeId, year, week, employee, body.contractedHours)
      if (!assignment) return problem({ title: 'Conflict', status: 409, code: 'EMPLOYEE_ALREADY_ASSIGNED' }, 409)
      return HttpResponse.json(assignment, { status: 201 })
    }),
    http.put(url('/assignments/:id'), async ({ params, request }) => {
      const ifMatch = request.headers.get('If-Match')
      const body = (await request.json()) as { contractedHours: number }
      log.push({ method: 'PUT', path: new URL(request.url).pathname, ifMatch, body })
      const found = db.findAssignment(String(params.id))
      if (!found) return problem({ title: 'Not Found', status: 404 }, 404)
      if (found.plan.closed) return problem({ title: 'Conflict', status: 409, code: 'WEEK_CLOSED' }, 409)
      if (ifMatch === null) return problem({ title: 'Precondition Required', status: 428 }, 428)
      if (Number(ifMatch) !== found.assignment.version) return problem({ title: 'Precondition Failed', status: 412 }, 412)
      if (body.contractedHours > 168) return problem(BAD_HOURS, 400)
      return HttpResponse.json(db.updateAssignment(found.assignment.id, body.contractedHours))
    }),
    http.delete(url('/assignments/:id'), ({ params, request }) => {
      const ifMatch = request.headers.get('If-Match')
      log.push({ method: 'DELETE', path: new URL(request.url).pathname, ifMatch })
      const found = db.findAssignment(String(params.id))
      if (!found) return problem({ title: 'Not Found', status: 404 }, 404)
      if (found.plan.closed) return problem({ title: 'Conflict', status: 409, code: 'WEEK_CLOSED' }, 409)
      if (ifMatch === null) return problem({ title: 'Precondition Required', status: 428 }, 428)
      if (Number(ifMatch) !== found.assignment.version) return problem({ title: 'Precondition Failed', status: 412 }, 412)
      db.removeAssignment(found.assignment.id)
      return new HttpResponse(null, { status: 204 })
    }),
  ]
}
