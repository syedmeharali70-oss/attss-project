# AUTTSS Security Audit & Fix Handoff
*Prepared for a local Claude Code session — paste this in as context before starting work.*

## Context

A prior Claude.ai chat session audited the AUTTSS repository (provided as a zip export, since GitHub wasn't connectable from that sandbox) and applied a first round of security fixes **in an isolated sandbox — none of this exists in the real repository yet.** This document is the ground truth for what was found, what was fixed, and what's still open, so this can be verified and completed for real, in the real project.

---

## Round 1 — Vulnerabilities Found & Fixed (Sandbox Only — Re-Verify in Real Repo)

### 1. Faculty Availability IDOR — CRITICAL
**File**: `src/app/api/faculty-availability/route.ts`
**Problem**: All 4 handlers (GET/POST/PUT/DELETE) trusted a client-supplied `facultyId` with zero check that it belonged to the authenticated caller. A FACULTY-role user could read or write *any other* faculty member's availability. GET with no `facultyId` at all returned *every* faculty member's records.
**Fix applied**: Added `resolveOwnershipContext()` to `src/lib/auth.ts` (reuses the existing `Faculty.userId` lookup pattern already established in `src/app/api/faculty/me/route.ts`). Applied to all 4 handlers — FACULTY role is now restricted to their own record; ADMIN unrestricted.

### 2. Faculty CRUD Privilege Escalation — CRITICAL
**File**: `src/app/api/faculty/route.ts`
**Problem**: POST/PUT/DELETE had zero role check. A FACULTY-role account could create new faculty accounts, edit any faculty member's record, or delete any faculty member.
**Fix applied**: Added an ADMIN-only gate to POST/PUT/DELETE. GET (directory listing) left open to both roles.

### 3. `/api/test-db` — Public Data Leak — HIGH
**File**: `src/app/api/test-db/route.ts`
**Problem**: Publicly accessible (listed in `middleware.ts` `publicRoutes`), leaked total user count, 5 real building records, and raw database error messages on failure.
**Fix applied**: Route deleted entirely (confirmed unused elsewhere first).

### 4. Dead `/api/seed` middleware entry
**Problem**: `/api/seed` was listed in `publicRoutes` but no such route file exists — latent risk if ever added later without updating middleware.
**Fix applied**: Removed from `publicRoutes`.

### 5. `JWT_SECRET!` Silent-Failure — HIGH
**File**: `src/lib/auth.ts`
**Problem**: `const JWT_SECRET = process.env.JWT_SECRET!` — if the env var was ever unset, this silently became the literal string `"undefined"` as the signing secret instead of failing loudly.
**Fix applied**: Now throws at module load if `JWT_SECRET` is missing.

### 6. Unused `next-auth` dependency — carried a CRITICAL CVE
**Problem**: `next-auth` was in `package.json` but genuinely unused (confirmed via exhaustive search — zero imports anywhere). `npm audit` showed it was the source of the repo's one critical-severity vulnerability.
**Fix applied**: Removed via `npm uninstall next-auth`. `npm audit` went from 9 vulnerabilities (1 critical) → 8 (0 critical).

---

## Round 2 — Additional Vulnerability Found & Fixed

### 7. Seven Routes Missing From `routeAccess` Entirely — CRITICAL
**File**: `src/middleware.ts`
**Problem**: `academic-terms`, `course-prerequisites`, `course-session-rules`, `curriculum-courses`, `faculty-course-expertise`, `section-course-assignments`, `soft-constraint-configs` were completely absent from the `routeAccess` map. Middleware only restricts roles for routes that match an entry — anything missing is reachable by **any authenticated role, including STUDENT**, with full read/write access. Three of these are **direct scheduler inputs** (session rules, faculty expertise, soft-constraint weights) — a logged-in student could have corrupted core scheduling configuration.
**Fix applied**: Added all 7 as `['ADMIN']` entries, matching the existing pattern for `courses`, `rooms`, `departments`, etc.

---

## What Was Checked and Found Correct (No Fix Needed)

- `timetable/by-faculty/[facultyId]` — already had the correct ownership pattern.
- `export/timetable/[termId]/[format]` — already had the correct ownership pattern.
- `timetable/by-section/[sectionId]`, `by-room/[roomId]`, `by-department/[departmentId]` — no ownership check, but confirmed **safe by design**: all gate on `publishedTimetable` (only exposes already-finalized, institution-public schedule data — the same info as a printed timetable poster, not private data).
- `published-timetables` (list) — no check needed, not personal data.
- `/api/student` — referenced in old `publicRoutes`/`routeAccess` but **no such route folder exists at all** — dead entry, harmless.

**Scope honesty**: the remaining ~45 ADMIN-only routes were confirmed to have correct role gating at the middleware level, but their *internal* logic (input validation edge cases, etc.) was not individually re-audited line by line.

---

## Tests Added (Sandbox Only)

- `vitest` + `vite-tsconfig-paths` installed as dev dependencies, `vitest.config.ts` added, `"test": "vitest run"` script added to `package.json`.
- `src/lib/auth.test.ts` — password hashing, JWT generation/verification/tamper-rejection, JWT_SECRET fail-safe.
- `src/lib/ownership.test.ts` — `resolveOwnershipContext()` logic, including the exact "Faculty A requests Faculty B's ID" attack scenario, confirmed blocked.
- `src/middleware.test.ts` — regression guard confirming all 7 previously-missing routes are present in `routeAccess` as ADMIN-only.
- **Result in sandbox: 22/22 passing.** This needs to be re-run for real in the actual environment — sandbox results are not a substitute for real verification.

---

## Explicitly NOT Done — Needs a Decision, Not Blind Implementation

### `isActive` / Account Deactivation Gap
`User.isActive` exists in the schema and is used by the deactivation feature, but `verifyToken`/`middleware.ts` never checks it — a deactivated account's existing JWT keeps working for up to 24h after deactivation. **Not implemented** because doing this correctly means adding a database call inside `middleware.ts`, which runs on every request — this needed verification against a real running server that wasn't available in the sandbox. **This is a good first task for Claude Code**, since it can actually run the dev server and test this properly.

### Full Token Revocation (logout invalidation)
Currently, logout only clears the cookie; a stolen token remains valid until natural expiry. A full fix (token versioning) requires a schema migration. Assessed as lower priority than the `isActive` fix for a first pilot — not implemented, tradeoffs explained in the original audit, needs your explicit decision.

### Multi-Tenancy
Confirmed the schema is single-tenant (no `tenantId`/`universityId` anywhere). Recommendation: **Option A (one deployment per university)** for the first 1–3 pilots rather than building shared-DB tenant isolation now — not implemented, architectural decision only.

---

## Never Verified For Real — Sandbox Environment Limitations, Not Code Problems

These all failed in the sandbox for reasons **unrelated to the code** — network restrictions specific to that sandbox blocked `binaries.prisma.sh` and `fonts.googleapis.com`. **These need to be run for real, right now, as the first priority:**

```bash
npx prisma generate
npx tsc --noEmit
npm run build
npm run test
```

The sandbox's bundled Prisma client was confirmed stale (missing `ViolationSeverity`, a real schema enum) — expect a real `prisma generate` to resolve a large fraction of the ~211 `tsc` errors seen in the sandbox, most of which are likely downstream of that staleness, not genuine bugs. **This needs to be confirmed, not assumed.**

---

## No Backup Strategy Exists

Confirmed: zero backup scripts, zero deployment config, zero CI/CD anywhere in the repo. Minimum needed before any pilot: automated daily DB dump, stored separately, with at least one verified test restore.

---

## Recommended Order of Operations for This Claude Code Session

1. **`/init`** — cheap, fast, gives Claude Code durable project context for everything after.
2. **Re-verify the fixes above are actually needed** — check the current state of each file listed before touching anything; don't assume this document is still accurate the moment it's written.
3. **Run `npx prisma generate`, `npx tsc --noEmit`, `npm run build`** — establish a real baseline. This is the single most important step neither of us could actually verify yet.
4. **Apply/re-verify the fixes above**, redoing them fresh against the real repo rather than blindly copying — verify each one compiles and behaves correctly using real tools.
5. **Re-run the real build + tests** after each logical group of changes, not just at the end.
6. **Then, and only then**, move to the `isActive` fix, backup strategy, and everything else still open.

Do not treat this document as ground truth to blindly trust — treat it as a checklist to verify against the real, current repository.
