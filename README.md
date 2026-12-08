# Shift Planner (frontend)

Web app to prepare the weekly shift schedules of a store's workers. It talks to the
[shift-planner backend](https://github.com/frcalderon/shift-planner-backend) (Spring Boot API) and to
Keycloak for login.

## Prerequisites

- [asdf](https://asdf-vm.com/) with the Node.js plugin. The version is pinned in `.tool-versions`
  (`asdf install` installs it).
- Docker, for the local PostgreSQL and Keycloak.
- Java 25, for the backend (see its README).

## Running locally, end to end

Run the three steps below in this order. The frontend runs on port 5173 only: the backend's CORS
configuration and the Keycloak client `shift-planner-web` accept that origin and nothing else.

### 1. Backend services (PostgreSQL and Keycloak)

From the backend repository (`shift-planner-backend`):

```bash
docker compose up -d     # starts PostgreSQL and Keycloak only (http://localhost:8180)
```

### 2. Backend API

```bash
./mvnw spring-boot:run   # API on http://localhost:8080, `dev` profile by default
```

`spring-boot:run` also starts the compose services automatically, so step 1 is optional. Check that the API is
up with `curl http://localhost:8080/actuator/health`.

The dev users (`admin` with role `ADMIN`, `manager` with role `MANAGER`) and their passwords are listed in the
backend README, section "Authentication (Keycloak)".

### 3. Frontend

From this repository:

```bash
npm ci
npm run dev              # http://localhost:5173
```

Open http://localhost:5173 and sign in with one of the dev users.

## End-to-end tests (Playwright)

The E2E tests in `e2e/` drive Chromium against the real stack (API + PostgreSQL + Keycloak). They are opt-in:
`npm test` and the PR CI do not run them.

1. Start the backend stack as described above (`docker compose up -d` and `./mvnw spring-boot:run`).
2. Copy `.env.e2e.example` to `.env.e2e.local` (git-ignored) and fill in the dev users from the backend README
   (`E2E_USERNAME`/`E2E_PASSWORD` for the manager, `E2E_ADMIN_USERNAME`/`E2E_ADMIN_PASSWORD` for the admin). The same
   variables can come from the environment instead.
3. Once: `npx playwright install chromium`.
4. `npm run e2e`. Playwright starts `npm run dev` on 5173 unless it is already running. The HTML report goes to
   `playwright-report/` (`npx playwright show-report`); traces and screenshots of failures to `test-results/`.

Tests log in through the Keycloak form (`e2e/support/login.ts`; per-user state in `e2e/.auth/`, git-ignored) and
create their data through the API with `TestApi` (`e2e/support/api.ts`): unique `e2e-<timestamp>-...` names, removed
in `afterAll` via `cleanup()`.

The `E2E` GitHub workflow (`.github/workflows/e2e.yml`, manual or on PRs to `main`) runs them against the backend's
`develop` branch. It needs the repository secrets `E2E_USERNAME`, `E2E_PASSWORD`, `E2E_ADMIN_USERNAME` and
`E2E_ADMIN_PASSWORD` (the dev realm users) and fails with a clear message if one is missing.

## Configuration

All the settings are optional. The defaults point at the local backend and Keycloak, so no file is needed
for the setup above. To override them, copy `.env.example` to `.env.local` (git-ignored) and edit it:

| Variable | Default | Meaning |
|---|---|---|
| `VITE_API_BASE_URL` | `http://localhost:8080/api/v1` | Base URL of the API |
| `VITE_KEYCLOAK_URL` | `http://localhost:8180` | Keycloak base URL |
| `VITE_KEYCLOAK_REALM` | `shift-planner` | Keycloak realm |
| `VITE_KEYCLOAK_CLIENT_ID` | `shift-planner-web` | Public Keycloak client used for login (PKCE) |

Missing or empty variables use the default. A variable that is set but invalid (for example a URL without
`http://` or `https://`) makes the app fail at startup with a message naming the variable. Typed access lives in
`src/config.ts`.

Never commit `.env` files with real values; only `.env.example` is tracked.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Vite dev server on port 5173 (strict: fails if the port is taken) |
| `npm run build` | Type check (`tsc -b`) and production build into `dist/` |
| `npm run preview` | Serves the production build on port 5173 |
| `npm test` | Unit and integration tests (Vitest) |
| `npm run e2e` | Playwright E2E tests against the real backend (see below; not part of `npm test`) |
| `npm run lint` | Lint with oxlint |
| `npx tsc -b` | Type check only |
| `npm run api:types` | Regenerates `src/api/schema.d.ts` from `api/shift-planner-api.yaml` |
| `npm run api:fetch-spec` | Downloads the spec from the running backend into `api/` (see below) |

## API spec and generated types

The backend's OpenAPI spec is committed as a snapshot in `api/shift-planner-api.yaml`. The types are generated
from it into `src/api/schema.d.ts` (do not edit that file by hand). Import the friendly aliases from
`src/api/types.ts`, not from the generated file.

To refresh them after the backend changes its API:

```bash
# Option A: copy the spec from the backend repository (the source of truth)
cp ../shift-planner-backend/src/main/resources/static/openapi/v1/shift-planner-api.yaml api/

# Option B: download it from a running backend (dev or test profile, Swagger enabled)
npm run api:fetch-spec                                 # from http://localhost:8080
SPEC_URL=http://host:port/openapi/v1/shift-planner-api.yaml npm run api:fetch-spec

# Then regenerate the types and commit both files
npm run api:types
```

CI runs `npm run api:types` and fails if `src/api/schema.d.ts` differs from the committed output, so always commit
the regenerated file together with the spec. `src/api/types.test.ts` checks key shapes at compile time; run
`npx tsc -b` after a refresh.

## Stack

React 19, TypeScript, Vite, Tailwind CSS, Vitest. See `AGENTS.md` for the conventions.
