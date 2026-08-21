# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

@AGENTS.md

AGENTS.md points at `node_modules/next/dist/docs/` because this project is pinned to **Next.js 16**, which has App Router changes not reflected in your training data. Check the relevant doc page (e.g. `01-app/`) before writing routing, caching, or navigation code you're not certain about.

## Commands

```bash
npm run dev            # Start dev server (localhost:3000)
npm run build           # Production build
npm start                # Start production server
npm run lint             # ESLint (flat config, eslint-config-next)
npx tsc --noEmit         # Type-check without emitting

npx prisma generate      # Regenerate the Prisma client after a schema.prisma change
npx prisma studio        # Browse the database
npx prisma db push       # Push schema.prisma changes to the DB (dev workflow — no migration files)
npx prisma migrate dev   # Create a migration (when you need a committed migration file)
npx prisma db seed       # Re-run prisma/seed.ts (default admin + BSCS/BSSE demo data)
npx tsx prisma/seed-bsit.ts   # Optional, additive BSIT program seed
```

There is no test runner configured in this project (no `test` script, no test files). Verify changes with `tsc --noEmit`, `npm run lint`, and manual/browser checks.

`.env` is present but there is no `.env.example`; required vars are `DATABASE_URL` (MySQL) and `JWT_SECRET`.

## Architecture

AUTTSS is a Next.js 16 App Router app that generates conflict-free university timetables with a server-side Genetic Algorithm. MySQL via Prisma is the only datastore; there is no separate backend service.

### Route groups (`src/app/`)

- `(auth)/login` — public login page
- `(dashboard)/...` — admin (and some shared) pages: data management CRUD screens, scheduling sessions, timetable results, analytics, audit log
- `(faculty)/faculty/...` — faculty-only pages (availability, profile, dashboard)
- `(student)/student/...` — student-only pages
- `api/...` — route handlers, one directory per resource, `route.ts` exporting `GET`/`POST`/`PUT`/`DELETE`

### Auth & RBAC — all enforced in `src/proxy.ts`

- Login (`/api/auth/login`) sets an **HttpOnly** `token` cookie containing a JWT (jose, HS256, 24h expiry, signed with `JWT_SECRET`). See `src/lib/auth.ts`.
- `src/proxy.ts` (Next.js's renamed successor to `middleware.ts` — the old filename still works as a deprecated alias, but this project migrated to the new one; see the file-level comment in `proxy.ts`) is the single choke point for both page and API protection:
  - `pageAccess` maps page path prefixes → allowed roles. A role mismatch on a page **redirects to the user's own home route** (`src/lib/auth/homeRoutes.ts`) rather than 403ing.
  - `routeAccess` maps `/api/...` prefixes → allowed roles, matched by `resolveRouteAccess()` (exact path or `/`-bounded prefix — deliberately NOT a plain `startsWith`, which previously let one route's role list leak onto an unrelated route sharing a text prefix; see the comment above `routeAccess`). A role mismatch on an API route returns JSON `403`.
  - `isAccountActive(userId)` re-checks `User.isActive` against the database on every request this runs for — a valid JWT only proves the user was active at login, so this is what makes deactivation take effect immediately rather than after up to 24h (the token's natural expiry).
  - On success, `proxy.ts` injects `x-user-id` / `x-user-role` headers; route handlers read identity via `src/lib/get-user.ts` (`getCurrentUser(request)`), never by re-verifying the JWT themselves.
- **Runtime**: `proxy.ts` runs on the **Node.js runtime** (the new `proxy.ts` convention defaults to it, stable since Next.js 15.5) — this project relies on that to call Prisma directly from `isAccountActive()`. The legacy `middleware.ts` filename defaults to **Edge**, which has no safe path to this project's Prisma client (no driver adapter / Accelerate configured) — don't rename this file back without re-adding an edge-compatible DB path first.
- When adding a new API resource or dashboard page, you almost always need a matching entry in `routeAccess`/`pageAccess` **and** in the `config.matcher` array at the bottom of `proxy.ts` — the matcher decides whether it even runs on that path.

### API route conventions

Every route handler in `src/app/api/**/route.ts` follows the same shape (see `src/app/api/courses/route.ts` as the canonical example):
- Zod schemas from `src/lib/validation.ts` validate request bodies; `formatZodErrors()` shapes the error payload.
- Responses are always `{ success: boolean, message?, data?, errors? }` JSON via `NextResponse.json(...)`.
- PUT/PATCH-style updates validate the full merged record (existing + patch) against the *create* schema, not just the patch fields, so partial updates can't produce an invalid entity.
- Deletes check dependent-row counts (`_count`) first and return `409` with a human-readable list of blockers instead of relying on FK constraint errors.
- Client-side calls go through `src/lib/apiFetch.ts` (`apiFetch`), a thin `fetch()` wrapper that force-sets `credentials: "include"` so the auth cookie is always sent.

### Prisma schema (`prisma/schema.prisma`, ~40 models)

- Every model uses a descriptive, `@map`-ped primary key column (`userId`/`user_id`, `courseId`/`course_id`, `sessionId`/`session_id`, etc.) — never a bare `id`. Match this convention for new models/fields.
- Core domain graph: `Department → Program → Curriculum → CurriculumCourse → Course`, `Faculty` (+ `FacultyCourseExpertise`, `FacultyAvailability`, `FacultyWorkloadPolicy`), `Building → Room`, `Section`, `TimeSlot`, `AcademicTerm`.
- Scheduling graph: `SchedulingSession` drives a GA run; `SectionCourseAssignment` is the unit the GA schedules; results land in `TimetableStaging` (per-generation convergence snapshots) and `TimetableEntry` (final placements), with `ConstraintViolation` / `ConstraintViolationArchive` alongside. `TimetableVersion` + `TimetableVersionEntry` support named snapshots and rollback. `ManualEditHistory` and `AuditLog` track admin edits and general actions.
- `PublishedTimetable` is the gate between a `SchedulingSession`'s results and what faculty/students can see.

### Genetic Algorithm scheduler (`src/lib/scheduler/`)

Operates entirely server-side on a 30-minute atomic time-slot grid (08:00–20:00, Mon–Sat), so variable session durations (including 90-minute sessions) and both MORNING/EVENING shifts are representable as discrete slot placements.

Pipeline, in call order:
1. `planning/planningOrchestrator.ts` (`planSession`) — orchestrates generation + validation before a run:
   - `planning/assignmentGenerator.ts` — idempotently generates any missing `SectionCourseAssignment` rows.
   - `planning/preRunValidator.ts` — read-only, never throws; produces a `PlanningReport` of blocking/non-blocking issues.
   - `dryRun: true` skips generation entirely (must guarantee zero writes) and validates only against already-persisted data.
2. `loader.ts` — loads and shapes all DB state into a `SchedulerInput`/`SchedulerMaps` for the GA.
3. `engine.ts` — the GA itself: greedy chromosome initialization (`createGreedyChromosome`), then generations of `tournamentSelect` → `singlePointCrossover` → `mutateChromosome` → `applyElitism`, driven by `runGA`. **Position invariant**: `chromosome[i].unitId === input.units[i].id` always — this is what makes crossover and fitness lookups safe; preserve it in any change to engine.ts.
4. `fitness.ts` / `constraints.ts` — hard constraints (double-booking, unavailability, workload limits — actively repaired) vs. soft constraints (slot/faculty/room preferences, consecutive-session avoidance, enrollment caps — weighted fitness penalties). The dominance invariant `hardViolationPenalty > softPenaltyScale × maxWeight × maxUnits` must hold — see the derivation comment in `config.ts` before changing any of those three constants.
5. `writer.ts` — persists `TimetableStaging` (buffered, flushed every `stagingBufferSize` generations) and final `TimetableEntry`/`ConstraintViolation` rows.

All tunable GA/scheduler constants live in `config.ts` (`SCHEDULER_CONFIG`) — do not hardcode magic numbers elsewhere in the scheduler modules. The RNG is deliberately unseeded `Math.random()` (see the comment in `config.ts` for why, and how to make it seedable if ever needed).

### Other conventions

- `next.config.ts` sets security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`) declaratively for every route — deliberately not in middleware, and CSP/HSTS are deliberately not yet configured (see comments in that file for why).
- `src/lib/rate-limiter.ts` / `rate-limiter-util.ts` wrap `rate-limiter-flexible` for endpoint throttling.
- `src/lib/auditService.ts` writes `AuditLog` entries for admin actions; `src/lib/versionService.ts` / `rollbackService.ts` / `diffService.ts` handle timetable version snapshot/restore/diff.
- Exports (CSV/Excel/PDF) live under `src/app/api/export/` and `src/lib/exportSerializers.ts`; PDF generation uses `pdfkit` with the bundled font at `src/lib/fonts/DejaVuSans.ttf`.
