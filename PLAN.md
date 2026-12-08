# shift-planner (frontend) — architecture and roadmap

Web SPA for planning the weekly shifts of a store's workers. It consumes the `shift-planner-backend` REST API
(`/api/v1`, the OpenAPI spec is the contract) and authenticates against Keycloak. The server is the source of
truth: there is no local persistence of planning data. The old local-first prototype (one week in `localStorage`)
was retired in #19; its `shift-planner:state` key is removed on startup and its data is discarded.

## 1. Architecture

| Concern | Choice |
|---|---|
| App | React 19 + TypeScript + Vite + Tailwind CSS 4, React Router |
| Auth | `keycloak-js` (Authorization Code + PKCE); roles ADMIN and MANAGER from `realm_access.roles` |
| HTTP | `src/api/client.ts` over openapi-fetch; types generated from `api/shift-planner-api.yaml` (`npm run api:types`); `ApiError` / `NetworkError`, `If-Match` for versioned writes |
| Server state | TanStack Query, keys from `src/api/queryKeys.ts`, global error toasts, optimistic shift edits with rollback |
| Tests | Vitest, Testing Library, MSW (unit and integration); Playwright E2E against the real backend (opt-in) |
| Runtime | asdf with `.tool-versions` |

Folders: `src/domain` (pure logic, no React), `src/api`, `src/auth`, `src/ui` (shared primitives),
`src/features/<area>` (stores, employees, schedule, planner, balance), `src/components` (week grid), `src/app` (shell, routes).

### Rules that must not be broken

- Hours are held as **minutes since midnight** (`09:30` is `570`); they travel as `"HH:mm"` and are converted only at
  the API boundary and when rendering. 15-minute grid, last end 23:45, hours are decimals with 2 places.
- Weeks are ISO-8601 (`year` is the week-based year, `week` 1–53); `dayOfWeek` 1 = Monday … 7 = Sunday.
- Versioned PUT/DELETE send `If-Match: <version>` and use the `version` from the response.
- Errors are `application/problem+json`; UI logic uses `code` / `errors[].code`, never `message`.
- The client merges touching or overlapping shifts of the same assignment and day (`domain/editPlan.ts`);
  shifts are never moved across days.

## 2. Routes

| Route | Screen |
|---|---|
| `/stores`, `/stores/:storeId` | Stores list and CRUD, store detail |
| `/stores/:storeId/hours` | Default weekly opening hours |
| `/stores/:storeId/weeks/:year/:week` | Week planner: assignments, week hours override, paintable shift grid |
| `/employees`, `/employees/:employeeId` | Employees CRUD, contracted hours, balance movements and adjustments |

## 3. Done

- Setup, CI, env config, routing and shell, Keycloak login, typed client, generated types, Query setup (#1–#8).
- Domain adapted to the API contract (#9).
- Stores, employees and default hours screens (#10–#12).
- Week planner: page and week navigation, weekly assignments, week hours overrides, grid wired to the shifts API (#13–#16).
- Real-time weekly stats per employee, per day and per week, live while dragging (#17).
- Employee balance history and adjustments (#18).
- Local-first state retired (#19).

## 4. Roadmap

Frontend only: responsive and accessibility pass (#20), Playwright E2E for the
critical flows (#25).

Blocked on the backend (P2):

| Frontend issue | Waits for |
|---|---|
| #21 Role-aware UI | backend #28 (role matrix), backend #29 (manager store restriction) |
| #22 Assign managers to stores | backend #29 (`/managers` endpoints) |
| #23 Close and lock a week | backend #21 (close endpoint), backend #22 (`WEEK_CLOSED` rejections) |
| #24 Schedule changes that conflict with shifts | backend #17 (`SCHEDULE_CONFLICTS_WITH_SHIFTS`) |
| Overlap message names the other store (planner, #16) | backend #70 (store in the `SHIFT_OVERLAP` 409); until then it says "possibly in another store" |

### Still out of scope

Coverage view with all workers overlaid, legal rest-period warnings, vacations and public holidays, copy previous
week and shift templates, printing or PDF export.
