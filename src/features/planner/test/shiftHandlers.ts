import { http, HttpResponse, type RequestHandler } from 'msw'
import { config } from '../../../config'
import type { DayHours, Shift, ShiftCreateRequest, ShiftUpdateRequest, WeekAssignmentOverview } from '../../../api/types'
import type { FakeWeek, FakeWeekDb } from './fakeWeekDb'
import { OPEN_ALL_WEEK_DAYS, makeShift } from './fixtures'
import { problem } from './overviewHandlers'

const url = (path: string) => `${config.apiBaseUrl}${path}`
const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3))
const TIME = /^([01]\d|2[0-3]):(00|15|30|45)$/

export type FakeWeekEntry = { storeId: string; year: number; week: number; plan: FakeWeek }

/**
 * A STRICT in-memory shifts backend for the planner tests. It enforces the backend rules a client can get wrong,
 * so a wrong request order or a stale version fails the test instead of passing silently:
 * - PUT/DELETE need `If-Match` (428 without it) equal to the current version (412 otherwise);
 * - business rules come before the version (409 `WEEK_CLOSED`, `STORE_CLOSED`, `SHIFT_OUTSIDE_STORE_HOURS` with
 *   `dayOfWeek`/`opensAt`/`closesAt`, `SHIFT_OVERLAP` with the `conflicting*` members:
 *   id, day, start/end, `conflictingStoreHidden` and, when visible, the store id and name taken from `db.stores`);
 * - overlaps are REJECTED, never merged, and checked for the employee across every store of the same ISO week;
 * - every PUT bumps the version; a POST starts at 0.
 * The weeks are registered in the `FakeWeekDb` too, so the overview handlers serve the same, changing, data.
 */
export class StrictShiftBackend {
  /** Every write (and shift read) received, in order: "DELETE sh2 @0 → 204", "PUT sh1 @0 → 200", "POST → 201". */
  readonly log: string[] = []
  private nextId = 1
  private gate: Promise<void> | null = null

  /** Stores the caller cannot access (a MANAGER): a conflict there is reported as `conflictingStoreHidden: true`. */
  readonly hiddenStoreIds = new Set<string>()
  /** Answers SHIFT_OVERLAP like an older backend: `conflictingShiftId` only. */
  legacyOverlap = false

  private readonly db: FakeWeekDb
  private readonly weeks: FakeWeekEntry[]

  constructor(db: FakeWeekDb, weeks: FakeWeekEntry[]) {
    this.db = db
    this.weeks = weeks
    for (const { storeId, year, week, plan } of weeks) db.setWeek(storeId, year, week, plan)
  }

  /** Holds every shift request until the returned function is called (to observe in-flight state). */
  hold(): () => void {
    let release = () => {}
    this.gate = new Promise((resolve) => (release = resolve))
    return () => {
      this.gate = null
      release()
    }
  }

  /** The writes only (no GET), for asserting the request order. */
  writes(): string[] {
    return this.log.filter((line) => !line.startsWith('GET'))
  }

  /** Every shift of a store's week, as stored. */
  shiftsOf(storeId: string): Shift[] {
    return this.weeks.filter((w) => w.storeId === storeId).flatMap((w) => this.assignments(w).flatMap((a) => a.shifts))
  }

  /** Changes the server data behind the client's back (another session). */
  remove(id: string) {
    const found = this.find(id)
    if (found) found.assignment.shifts = found.assignment.shifts.filter((s) => s.id !== id)
  }

  bumpVersion(id: string) {
    const found = this.find(id)
    if (found) this.replace(found.assignment, { ...found.shift, version: found.shift.version + 1 })
  }

  handlers(): RequestHandler[] {
    return [
      http.get(url('/shifts/:id'), async ({ params }) => {
        const found = this.find(String(params.id))
        return this.respond(`GET ${String(params.id)}`, found ? HttpResponse.json(found.shift) : notFound())
      }),
      http.post(url('/shifts'), async ({ request }) => {
        await this.gate
        const body = (await request.json()) as ShiftCreateRequest
        const entry = this.weeks.find((w) => this.assignments(w).some((a) => a.id === body.assignmentId))
        const assignment = entry && this.assignments(entry).find((a) => a.id === body.assignmentId)
        if (!entry || !assignment) return this.respond('POST', notFound())
        const violation = this.check(entry, assignment, body, undefined)
        if (violation) return this.respond('POST', violation)
        const shift = makeShift({
          id: `srv-${this.nextId++}`,
          assignmentId: assignment.id,
          dayOfWeek: body.dayOfWeek,
          startTime: body.startTime,
          endTime: body.endTime,
          version: 0,
        })
        assignment.shifts = [...assignment.shifts, shift]
        return this.respond('POST', HttpResponse.json(shift, { status: 201 }))
      }),
      http.put(url('/shifts/:id'), async ({ params, request }) => {
        await this.gate
        const id = String(params.id)
        const ifMatch = request.headers.get('If-Match')
        const line = `PUT ${id} @${ifMatch ?? '-'}`
        if (ifMatch === null) return this.respond(line, preconditionRequired())
        const found = this.find(id)
        if (!found) return this.respond(line, notFound())
        const body = (await request.json()) as ShiftUpdateRequest
        const violation = this.check(found.entry, found.assignment, body, id)
        if (violation) return this.respond(line, violation)
        if (Number(ifMatch) !== found.shift.version) return this.respond(line, stale())
        const shift: Shift = { ...found.shift, ...body, version: found.shift.version + 1 }
        this.replace(found.assignment, shift)
        return this.respond(line, HttpResponse.json(shift))
      }),
      http.delete(url('/shifts/:id'), async ({ params, request }) => {
        await this.gate
        const id = String(params.id)
        const ifMatch = request.headers.get('If-Match')
        const line = `DELETE ${id} @${ifMatch ?? '-'}`
        if (ifMatch === null) return this.respond(line, preconditionRequired())
        const found = this.find(id)
        if (!found) return this.respond(line, notFound())
        if (found.entry.plan.closed) return this.respond(line, weekClosed())
        if (Number(ifMatch) !== found.shift.version) return this.respond(line, stale())
        found.assignment.shifts = found.assignment.shifts.filter((s) => s.id !== id)
        return this.respond(line, new HttpResponse(null, { status: 204 }))
      }),
    ]
  }

  private respond(line: string, response: Response): Response {
    this.log.push(`${line} → ${response.status}`)
    return response
  }

  private assignments(entry: FakeWeekEntry): WeekAssignmentOverview[] {
    return entry.plan.assignments ?? []
  }

  private find(id: string) {
    for (const entry of this.weeks) {
      for (const assignment of this.assignments(entry)) {
        const shift = assignment.shifts.find((s) => s.id === id)
        if (shift) return { entry, assignment, shift }
      }
    }
    return undefined
  }

  private replace(assignment: WeekAssignmentOverview, shift: Shift) {
    assignment.shifts = assignment.shifts.map((s) => (s.id === shift.id ? shift : s))
  }

  /** Validation and business rules, in the backend's order (all before the version check). */
  private check(
    entry: FakeWeekEntry,
    assignment: WeekAssignmentOverview,
    body: ShiftCreateRequest | ShiftUpdateRequest,
    selfId: string | undefined,
  ): Response | undefined {
    if (!TIME.test(body.startTime) || !TIME.test(body.endTime) || minutes(body.endTime) <= minutes(body.startTime)) {
      return problem(
        { title: 'Bad Request', status: 400, errors: [{ field: 'endTime', code: 'InvalidTimeRange', message: 'invalid' }] },
        400,
      )
    }
    if (entry.plan.closed) return weekClosed()

    const days: DayHours[] = entry.plan.days ?? OPEN_ALL_WEEK_DAYS
    const hours = days.find((d) => d.dayOfWeek === body.dayOfWeek)
    if (!hours || hours.closed || !hours.opensAt || !hours.closesAt) {
      return problem({ title: 'Conflict', status: 409, code: 'STORE_CLOSED', dayOfWeek: body.dayOfWeek }, 409)
    }
    if (minutes(body.startTime) < minutes(hours.opensAt) || minutes(body.endTime) > minutes(hours.closesAt)) {
      return problem(
        {
          title: 'Conflict',
          status: 409,
          code: 'SHIFT_OUTSIDE_STORE_HOURS',
          dayOfWeek: body.dayOfWeek,
          opensAt: hours.opensAt,
          closesAt: hours.closesAt,
        },
        409,
      )
    }

    // The same employee, any store, same ISO week and day; half-open ranges (touching is not overlapping).
    const conflicting = this.weeks
      .filter((w) => w.year === entry.year && w.week === entry.week)
      .flatMap((w) => this.assignments(w).map((a) => ({ storeId: w.storeId, assignment: a })))
      .filter(({ assignment: a }) => a.employeeId === assignment.employeeId)
      .flatMap(({ storeId, assignment: a }) => a.shifts.map((shift) => ({ storeId, shift })))
      .find(
        ({ shift: s }) =>
          s.id !== selfId &&
          s.dayOfWeek === body.dayOfWeek &&
          minutes(s.startTime) < minutes(body.endTime) &&
          minutes(body.startTime) < minutes(s.endTime),
      )
    if (conflicting) {
      const { shift, storeId } = conflicting
      const base = { title: 'Conflict', status: 409, code: 'SHIFT_OVERLAP', conflictingShiftId: shift.id }
      if (this.legacyOverlap) return problem(base, 409)
      const details = {
        ...base,
        conflictingDayOfWeek: shift.dayOfWeek,
        conflictingStartTime: shift.startTime,
        conflictingEndTime: shift.endTime,
      }
      if (this.hiddenStoreIds.has(storeId)) return problem({ ...details, conflictingStoreHidden: true }, 409)
      const name = this.db.stores.find((store) => store.id === storeId)?.name ?? `Store ${storeId}`
      return problem({ ...details, conflictingStoreHidden: false, conflictingStoreId: storeId, conflictingStoreName: name }, 409)
    }
    return undefined
  }
}

const notFound = () => problem({ title: 'Not Found', status: 404 }, 404)
const stale = () => problem({ title: 'Precondition Failed', status: 412 }, 412)
const preconditionRequired = () => problem({ title: 'Precondition Required', status: 428 }, 428)
const weekClosed = () => problem({ title: 'Conflict', status: 409, code: 'WEEK_CLOSED' }, 409)
