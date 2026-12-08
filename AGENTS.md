# shift-planner-frontend

Web SPA for planning the weekly shifts of a store's workers. It consumes the `shift-planner-backend` REST API
and authenticates with Keycloak. `README.md` explains how to run it locally with the backend.

## Stack
- React 19, TypeScript 6, Vite 8, Tailwind CSS 4. Node version pinned in `.tool-versions` (asdf).
- Tests: Vitest (unit and integration), Testing Library + user-event + jest-dom, MSW for HTTP mocks.
- Lint: oxlint (`.oxlintrc.json`).
- Planned libraries (per the feature document): React Router, keycloak-js (login), openapi-typescript + openapi-fetch,
  TanStack Query, Playwright (E2E, installed). Do not add other runtime dependencies without a strong reason.

## Commands
| Action | Command |
|---|---|
| Install | `npm ci` |
| Dev server (port 5173, strict) | `npm run dev` |
| Type check | `npx tsc -b` |
| Unit and integration tests | `npm test` |
| Lint | `npm run lint` |
| Build (type check + bundle) | `npm run build` |
| Preview the build (port 5173) | `npm run preview` |
| E2E (needs the backend stack, see README; creds in `.env.e2e.local`) | `npm run e2e` |
| Regenerate API types from `api/shift-planner-api.yaml` | `npm run api:types` |
| Download the spec from a running backend | `npm run api:fetch-spec` (optional `SPEC_URL`) |

Run `npm run lint`, `npx tsc -b`, `npm test` and `npm run build` before reporting a task as done.

## Configuration
- Vite env variables `VITE_API_BASE_URL`, `VITE_KEYCLOAK_URL`, `VITE_KEYCLOAK_REALM`, `VITE_KEYCLOAK_CLIENT_ID`.
  Typed in `src/vite-env.d.ts`; read only through `src/config.ts` (`config`, `parseConfig(env)`). Missing values
  fall back to the defaults documented in `.env.example`; invalid values fail at startup.
- Only `.env.example` is tracked. `.env*.local` files are git-ignored and must never contain secrets that get committed.
- The dev server and preview run on port 5173: the only origin allowed by the backend CORS and by the Keycloak client.

## Folder structure
- `src/domain/`: pure logic, no React. Unit-tested.
- `src/api/`: HTTP client and generated API types. `api/shift-planner-api.yaml` is the committed spec snapshot;
  `src/api/schema.d.ts` is generated from it by `npm run api:types` (never edit by hand; CI fails if stale).
  Import the aliases from `src/api/types.ts`. To refresh: copy the spec from the backend (or `npm run api:fetch-spec`),
  run `npm run api:types`, commit both.
- HTTP: use `api` from `src/api/client.ts` (`api.get/post/put/delete` return data or throw `ApiError`/`NetworkError`; `ifMatch(version)`
  for versioned writes; `fetchAllPages` for paged lists). Never call `fetch` outside `src/api` (oxlint rule).
- Server state: TanStack Query. `QueryProvider` (`src/app`) installs global error toasts; build keys only with `queryKeys`
  (`src/api/queryKeys.ts`). Mutation `meta: { invalidates: [...keys] }` refetches on 412; `meta: { silent: true }` skips the
  global toast. User-facing error copy lives in `src/api/errorMessages.ts`; forms map `errors[].field` with
  `useServerFieldErrors()` / `applyServerErrors` (`src/api/formErrors.ts`). Notifications: `useToast()` (`src/ui/toast`).
  Tests: `renderWithProviders` already provides toasts and a fresh QueryClient (`withQuery()`).
- `src/features/<area>/`: screens, hooks and their tests.
- `src/components/`, `src/state/`: existing UI and state code (being migrated to the structure above).
- `src/config.ts`: typed environment access.

## Domain and API conventions
- API base `/api/v1`. The contract is the backend OpenAPI spec:
  `shift-planner-backend/src/main/resources/static/openapi/v1/shift-planner-api.yaml`.
- Weeks are ISO-8601: `year` is the ISO week-based year, `week` is 1–53. `dayOfWeek` is ISO (1 = Monday … 7 = Sunday).
- Times travel as `"HH:mm"` and are held as minutes since midnight inside the app; convert only at the API boundary
  and when rendering. 15-minute granularity; hours are decimals with 2 places.
- PUT/DELETE of versioned resources send `If-Match: <version>` (plain integer) and use the `version` from the response.
- Errors are `application/problem+json`. UI logic relies on `code` and `errors[].code`, never on `message`.

## Testing policy
- Unit tests (Vitest) for all pure logic and hooks.
- Integration tests (Vitest + Testing Library + MSW) for every screen or flow that touches the API, including error
  paths (400 field errors, 409 codes, 412 stale version).
- E2E (Playwright, against the real backend and Keycloak) for critical flows, run as an opt-in workflow. Specs and
  helpers live in `e2e/` (own `tsconfig.e2e.json`, excluded from Vitest); data is created through the API with
  `TestApi` using unique `e2e-<timestamp>` names and removed in `afterAll`. Credentials come from `E2E_*` env
  variables (`.env.e2e.local`, git-ignored); never commit them.
- Never disable or skip tests to make them pass. Report real command output.

## Git workflow
- Base branch `develop`. Never commit to or merge into `main` directly.
- One branch per issue: `feature/GH-<N>-<short-slug>` (or `ci/`, `chore/`, `fix/`).
- Conventional Commits in English (`feat(planner): ...`, `test: ...`, `ci: ...`). Commit messages end with the
  `Co-Authored-By` trailer of the agent that wrote them.
- PRs target `develop`. Title in Conventional Commit style; body with summary, `Closes #N`, test evidence and review
  receipt. Squash-merge only after CI is green and the review is approved; delete the branch after merge.

## Feature documents
Larger work is tracked in `.agents/features/<slug>.md` (objective, decisions, phases, status, review receipt).
