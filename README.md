# AUTTSS — Automated University Timetable Scheduling System

A full-stack web application that generates, manages, and publishes conflict-free university timetables using a Genetic Algorithm. Built as a Final Year Project.

---

## Tech Stack

| Layer | Technology |
|---|---|
| Framework | Next.js 14 (App Router) |
| Language | TypeScript |
| Database | MySQL |
| ORM | Prisma |
| Auth | JWT · HttpOnly cookie · 24 h session |
| Validation | Zod |
| Styling | Tailwind CSS |

---

## Prerequisites

- **Node.js** 18 or later
- **MySQL** 8.0 or later (running locally or remotely)
- **npm** (bundled with Node.js)

---

## Setup

### 1. Clone the repository

```bash
git clone <repo-url>
cd auttss
```

### 2. Install dependencies

```bash
npm install
```

### 3. Configure environment variables

```bash
cp .env.example .env
```

Edit `.env` and set your values:

```env
DATABASE_URL="mysql://root:password@localhost:3306/auttss"
JWT_SECRET="your-long-random-secret"
NODE_ENV="development"
```

Generate a secure `JWT_SECRET`:

```bash
node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"
```

### 4. Create the database

Create the `auttss` database in MySQL (or whatever name you used in `DATABASE_URL`):

```sql
CREATE DATABASE auttss;
```

### 5. Push the schema

```bash
npx prisma db push
```

### 6. Seed initial data

```bash
npx prisma db seed
```

This creates the default admin account and any required reference data.

### 7. Start the development server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) and log in with the seeded admin credentials.

---

## Building for production

```bash
npm run build
npm start
```

---

## Project Structure

```
src/
├── app/
│   ├── (auth)/           # Login page
│   ├── (dashboard)/      # Admin + shared pages (timetable, etc.)
│   ├── (faculty)/        # Faculty-only pages
│   ├── (student)/        # Student-only pages
│   └── api/              # API route handlers
├── components/           # Shared UI components
├── lib/
│   ├── auth.ts           # JWT helpers, password hashing
│   ├── apiFetch.ts       # Authenticated fetch wrapper (credentials: include)
│   ├── prisma.ts         # Prisma client singleton
│   ├── scheduler/        # Genetic Algorithm engine
│   └── validation.ts     # Zod schemas
└── middleware.ts          # Route protection + RBAC
```

---

## User Roles

| Role | Access |
|---|---|
| **ADMIN** | Full system access — manages all data, runs the scheduler, publishes timetables |
| **FACULTY** | View own timetable and configured availability slots |
| **STUDENT** | View timetable for their section |

All routes are protected by middleware. Role mismatches redirect to the user's home dashboard rather than returning a 403.

---

## Core Workflow

1. **Configure data** — Admin enters departments, programs, curricula, courses, faculty, rooms, time slots, and sections via the Data Management pages.
2. **Assign courses** — Admin creates section–course assignments (which faculty teaches which course in which section).
3. **Set constraints** — Admin configures faculty availability and soft constraint weights.
4. **Generate** — Admin creates a Scheduling Session and triggers the Genetic Algorithm (`POST /api/generate`).
5. **Review** — Admin inspects timetable entries, constraint violations, and convergence data on the Timetable Result page.
6. **Edit** — Admin can manually edit entries, swap slots, and save named versions for rollback.
7. **Publish** — Admin publishes the timetable, making it visible to faculty and students.
8. **View** — Faculty see their own schedule at `/timetable`. Students select their section and see their schedule.

---

## Genetic Algorithm

The scheduler (`src/lib/scheduler/`) runs entirely server-side.

- **Population size:** 30 chromosomes
- **Max generations:** 200
- **Hard constraints** (violations eliminate the chromosome): room conflicts, faculty double-booking, slot capacity
- **Soft constraints** (weighted fitness penalties): faculty availability preferences, gap minimisation, room-change minimisation
- Results are written to `TimetableEntry` and `TimetableStaging` tables for convergence tracking.

---

## Authentication

- Login sets an **HttpOnly cookie** (`token`) containing a signed JWT. The cookie is never readable by JavaScript.
- Every API request is authenticated by `middleware.ts`, which reads the cookie, verifies the JWT, and injects `x-user-id` and `x-user-role` headers for downstream route handlers.
- Sessions last **24 hours**. Logout clears the cookie server-side.

---

## API Overview

All API routes are under `/api/`. Protected routes require the HttpOnly cookie.

| Prefix | Roles | Purpose |
|---|---|---|
| `/api/auth/*` | Public / All | Login, logout, register, session identity |
| `/api/generate` | ADMIN | Trigger GA scheduling |
| `/api/timetable/*` | All | Read published timetable entries |
| `/api/scheduling-sessions` | ADMIN | Manage scheduling sessions |
| `/api/timetable-entries` | ADMIN | Edit timetable entries |
| `/api/timetable-versions` | ADMIN | Save and restore named versions |
| `/api/analytics/*` | ADMIN | Session performance metrics |
| `/api/audit-log` | ADMIN | Action history |
| `/api/published-timetables` | All | List published timetables |
| `/api/faculty/*` | ADMIN, FACULTY | Faculty data and self-identity |
| `/api/faculty-availability` | ADMIN, FACULTY | Availability slots |
| `/api/export/*` | ADMIN, FACULTY | CSV / Excel / PDF export |

---

## Key Commands

```bash
npm run dev          # Start development server
npm run build        # Build for production
npm start            # Start production server
npx prisma studio    # Open Prisma database browser
npx prisma db push   # Sync schema to database (dev)
npx prisma db seed   # Seed initial data
npx tsc --noEmit     # Type-check without building
```