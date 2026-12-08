---
slug: frontend-api-integration
state: implementing
size: L
risk: high
plan_approved: yes
base: 0e3ded173e8bcd62015ed9b890e49f4178154aba
candidate:
tests: pending
review: pending
corrections: 0
---

# Frontend integrated with the shift-planner API

## Objetivo
Turn the local-first MVP into an SPA that works against `shift-planner-backend`: Keycloak login,
store/employee management, ISO-week planning with a paintable grid persisted through the API,
real-time stats, balance, and (when the backend lands it) roles and week closure.

## Contexto
- Backend contract: OpenAPI at `shift-planner-backend/src/main/resources/static/openapi/v1/shift-planner-api.yaml` (branch develop).
- Starting point: F0–F3 of `PLAN.md` done; F4 grid largely implemented (`src/components/DayColumn.tsx`, `ShiftBlock.tsx`), F5/F6 partial; no router, HTTP, auth or CI.
- Backlog: GitHub issues #1–#25 in `frcalderon/shift-planner-frontend` (label `frontend`, project "Shift Planner").

## Criterios de aceptación
- [ ] Every P0/P1 issue merged into `develop` with unit + integration tests and green CI.
- [ ] A manager can log in, configure a store, assign employees to an ISO week and paint their shifts; data survives reload (server).
- [ ] Playwright E2E covers login and planning a week against the real backend.
- [ ] P2 issues blocked on backend work are delivered when the backend endpoints exist, or left documented as blocked.

## Decisiones
| Decisión | Elegido | Alternativa | Por qué |
|---|---|---|---|
| Merge policy | Agents squash-merge into `develop` after green CI + reviewer approval; never `main` | User merges each PR | User decision 2026-12-07; dependencies chain |
| Overlapping shifts of same assignment/day | Client merges (PUT survivor + DELETE absorbed) | Reject / allow touching only | User decision; keeps MVP UX |
| Auth library | keycloak-js | oidc-client-ts + react-oidc-context | User decision |
| Other libs | React Router, openapi-typescript + openapi-fetch, TanStack Query, Testing Library + MSW, Playwright | — | Accepted by user |
| Test levels | Vitest unit + Testing Library/MSW integration per issue; Playwright E2E vs real backend (manual workflow) | MSW only | User decision |

## Plan
Each phase = one GitHub issue (spec in the issue body). Order respects "Depends on".

### Wave 1 — Foundations
- [x] #1 env + docs (+ this doc, AGENTS.md)
- [ ] #2 component testing (Testing Library + MSW)
- [ ] #3 CI
- [ ] #6 OpenAPI types
- [ ] #9 domain → API contract (ISO weeks, dayOfWeek 1–7)
### Wave 2 — Platform
- [ ] #4 routing + shell
- [ ] #5 Keycloak login (keycloak-js)
- [ ] #7 HTTP client
- [ ] #8 TanStack Query + error feedback
- [ ] #25 Playwright E2E infra
### Wave 3 — Resources
- [ ] #10 stores
- [ ] #11 default hours
- [ ] #12 employees
- [ ] #18 balance
### Wave 4 — Planner
- [ ] #13 week planner page
- [ ] #15 assignments
- [ ] #14 week overrides
- [ ] #16 grid ↔ shifts API
- [ ] #17 stats
- [ ] #19 retire local-first + PLAN.md
- [ ] #20 responsive + a11y
### Wave 5 — Blocked on backend
- [ ] #21 RBAC UI (backend #28/#29)
- [ ] #22 managers (backend #29)
- [ ] #23 close week (backend #21/#22)
- [ ] #24 schedule conflicts (backend #17)

## Recibo de revisión
Per-issue receipts live in each PR description (base, candidate hash, risk, verdict, findings, correction).

## Registro
- 2026-12-07 — Backlog #1–#24 created after backend review.
- 2026-12-07 — User approved full development; decisions recorded above. `develop` branch created from `main` (0e3ded1).
