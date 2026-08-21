import { NextResponse }      from 'next/server';
import type { NextRequest }  from 'next/server';
import { verifyToken }       from './lib/auth';
import { getHomeRoute }      from './lib/auth/homeRoutes';
import { prisma }            from './lib/prisma';

// Routes that do not require authentication
export const publicRoutes = [
  '/api/auth/login',
  '/api/auth/logout',
  '/api/auth/register',
];

// Role-based access map for API routes.
// Keys are matched by exact path or by prefix-with-boundary — see
// matchesRoute()/resolveRouteAccess() below
// (pathname === route || pathname.startsWith(`${route}/`)).
// A plain pathname.startsWith(route) (no boundary) would let a route whose
// name merely shares a text prefix with another key — e.g.
// '/api/timetable-entries' vs '/api/timetable', or
// '/api/faculty-course-expertise' vs '/api/faculty' — silently inherit
// whichever entry happens to be declared earlier and matches as a raw
// substring, even though it is a distinct resource with its own (narrower)
// intended role list. Every resource that needs role restriction MUST have
// its own entry here; do not rely on a sibling prefix to cover it.
export const routeAccess: Record<string, string[]> = {
  '/api/admin':                     ['ADMIN'],
  '/api/faculty-workload-policy':   ['ADMIN'],
  '/api/faculty-availability':      ['ADMIN', 'FACULTY'],
  '/api/faculty-course-expertise':  ['ADMIN'],
  '/api/faculty':                   ['ADMIN', 'FACULTY'],
  '/api/student':                   ['ADMIN', 'FACULTY', 'STUDENT'],
  '/api/generate':                  ['ADMIN'],
  '/api/courses':                   ['ADMIN'],
  '/api/course-prerequisites':      ['ADMIN'],
  '/api/course-session-rules':      ['ADMIN'],
  '/api/rooms':                     ['ADMIN'],
  '/api/sections':                  ['ADMIN'],
  '/api/section-course-assignments': ['ADMIN'],
  '/api/departments':               ['ADMIN'],
  '/api/programs':                  ['ADMIN'],
  '/api/buildings':                 ['ADMIN'],
  '/api/curricula':                 ['ADMIN'],
  '/api/curriculum-courses':        ['ADMIN'],
  '/api/academic-terms':            ['ADMIN'],
  '/api/soft-constraint-configs':   ['ADMIN'],
  '/api/time-slots':                ['ADMIN'],
  '/api/scheduling-sessions':       ['ADMIN'],
  '/api/timetable-entries':         ['ADMIN'],
  '/api/timetable-staging':         ['ADMIN'],
  '/api/timetable-versions':        ['ADMIN'],
  '/api/timetable':                 ['ADMIN', 'FACULTY', 'STUDENT'],
  '/api/constraint-violations':     ['ADMIN'],
  '/api/published-timetables':      ['ADMIN', 'FACULTY', 'STUDENT'],
  '/api/audit-log':                 ['ADMIN'],
  '/api/users':                     ['ADMIN'],
  '/api/analytics':                 ['ADMIN'],
  '/api/export/session':            ['ADMIN'],
  '/api/export/timetable':          ['ADMIN', 'FACULTY'],
  '/api/test-db':                   ['ADMIN'],
};

// Page-level RBAC for role-specific dashboard areas.
// Each entry defines which roles may access the given path prefix.
// Roles NOT listed will be redirected to their own home route instead of
// receiving a generic 403, keeping the UX smooth.
const pageAccess: Record<string, string[]> = {
  '/dashboard':         ['ADMIN'],
  '/users':             ['ADMIN'],
  '/reports':           ['ADMIN'],
  '/faculty/dashboard': ['ADMIN', 'FACULTY'],
  '/faculty/profile':       ['ADMIN', 'FACULTY'],
  '/faculty/availability':   ['ADMIN', 'FACULTY'],
  '/student/dashboard': ['ADMIN', 'STUDENT'],
  '/student/profile':   ['ADMIN', 'STUDENT'],
  '/student/courses':   ['ADMIN', 'STUDENT'],
  '/timetable':         ['FACULTY', 'STUDENT'],
};

// Boundary-safe prefix match: pathname must equal the route exactly, or be
// nested under it (`${route}/...`). A plain pathname.startsWith(route) is
// unsafe — see the comment above routeAccess for the vulnerability this
// caused (e.g. '/api/timetable-entries' being swallowed by '/api/timetable').
function matchesRoute(pathname: string, route: string): boolean {
  return pathname === route || pathname.startsWith(`${route}/`);
}

/**
 * Resolves the allowed-roles list for an API pathname, or undefined if the
 * path has no entry (in which case any authenticated user may access it —
 * see the "Missing from routeAccess" gap this once had for several
 * data-management resources).
 *
 * Exported (pure, no request/Next.js dependency) so tests can assert the
 * exact resolved role list per path without needing to invoke the Next.js
 * middleware runtime — this is what caught both the boundary-shadowing bug
 * and the missing-entry gap during the security audit, and is the
 * regression surface for both classes of bug going forward.
 */
export function resolveRouteAccess(pathname: string): string[] | undefined {
  const match = Object.entries(routeAccess).find(([route]) => matchesRoute(pathname, route));
  return match?.[1];
}

/** Same boundary-safe matching, for the public (unauthenticated) API routes. */
export function isPublicApiRoute(pathname: string): boolean {
  return publicRoutes.some((route) => matchesRoute(pathname, route));
}

/**
 * Checks the user's *current* isActive flag in the database — not the value
 * baked into the JWT at login time.
 *
 * A valid, unexpired JWT is only proof that the user was active at login.
 * Deactivating a User.isActive account previously had no effect on that
 * user's existing session: the token kept authenticating successfully for
 * up to 24h (its full expiry) because nothing ever re-checked isActive
 * afterward. This closes that gap by hitting the DB on every request this
 * runs for — safe now because this file runs on the Node.js runtime (see
 * the file-level comment for why it was renamed from middleware.ts), where
 * Prisma's standard (non-Edge) client works.
 *
 * Returns false (deny) if the user no longer exists at all, so a deleted
 * account's stale token is rejected the same way a deactivated one is.
 */
export async function isAccountActive(userId: number): Promise<boolean> {
  const user = await prisma.user.findUnique({
    where:  { userId },
    select: { isActive: true },
  });
  return user?.isActive === true;
}

// Next.js 16 renamed the `middleware.ts` file convention to `proxy.ts`
// (the old name is deprecated but still functional as a legacy alias).
// This file was deliberately migrated to the new convention for a
// functional reason, not just to silence the deprecation warning: the new
// `proxy.ts` convention defaults to the Node.js runtime (stable since
// v15.5), whereas the legacy `middleware.ts` alias still defaults to Edge.
// Edge has no safe path to this project's Prisma client (no driver
// adapter / Accelerate configured — see the `isAccountActive` comment
// above), so the isActive-on-every-request check below could not have
// been implemented under the old filename.
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // ── Frontend page protection ─────────────────────────────────────────────
  const cookieToken = request.cookies.get('token')?.value;

  // Redirect logged-in users away from the login page to their home route.
  // Uses the centralized getHomeRoute helper so the destination is always
  // derived from one source of truth.
  //
  // Only redirects for a token that is BOTH structurally valid AND still
  // active. Getting either check wrong here creates an infinite redirect
  // loop, not just a wrong destination:
  //   - An invalid/expired token must NOT redirect to getHomeRoute(undefined)
  //     ("/login") — that would redirect /login to itself on every request.
  //   - A valid-but-deactivated account must NOT redirect to its old home
  //     route — the page-protection block below would immediately bounce
  //     that request back to /login, which would hit this block again and
  //     redirect to the home route again, forever.
  // In both cases, falling through to render the login page normally is
  // the only loop-safe behavior.
  if (pathname === '/login' && cookieToken) {
    const decoded = await verifyToken(cookieToken);
    if (decoded && (await isAccountActive(decoded.userId))) {
      return NextResponse.redirect(
        new URL(getHomeRoute(decoded.role), request.url),
      );
    }
  }

  // Determine whether this path is a protected page area.
  const matchedPagePrefix = Object.keys(pageAccess).find(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );

  if (matchedPagePrefix) {
    // Unauthenticated users go to login.
    if (!cookieToken) {
      return NextResponse.redirect(new URL('/login', request.url));
    }

    // Verify the JWT and extract the role.
    const decoded  = await verifyToken(cookieToken);

    // A deactivated (or deleted) account's still-unexpired token is treated
    // exactly like no token at all — straight to login, not to
    // getHomeRoute(), since a deactivated account has no legitimate home
    // route to land on.
    if (decoded && !(await isAccountActive(decoded.userId))) {
      return NextResponse.redirect(new URL('/login', request.url));
    }

    const role     = decoded?.role?.toUpperCase() ?? '';
    const allowed  = pageAccess[matchedPagePrefix];

    // Non-matching role is redirected to their own home page, not a blank 403.
    if (!decoded || !allowed.includes(role)) {
      return NextResponse.redirect(
        new URL(getHomeRoute(decoded?.role), request.url),
      );
    }
  }

  // Non-API paths that are not page-access-controlled pass through.
  if (!pathname.startsWith('/api')) {
    return NextResponse.next();
  }

  // ── API protection ───────────────────────────────────────────────────────
  if (isPublicApiRoute(pathname)) {
    return NextResponse.next();
  }

  // All authenticated requests use the HttpOnly cookie set by /api/auth/login.
  const token = cookieToken ?? null;

  if (!token) {
    return NextResponse.json(
      { success: false, message: 'Authentication required' },
      { status: 401 },
    );
  }

  const decoded = await verifyToken(token);
  if (!decoded) {
    return NextResponse.json(
      { success: false, message: 'Invalid or expired token' },
      { status: 401 },
    );
  }

  // Reject a still-unexpired token for an account that has since been
  // deactivated (or deleted). Without this, deactivation had no effect on
  // an already-issued session until it naturally expired (up to 24h later).
  if (!(await isAccountActive(decoded.userId))) {
    return NextResponse.json(
      { success: false, message: 'Account has been deactivated' },
      { status: 401 },
    );
  }

  // Role-based access control for API routes.
  const allowedRoles = resolveRouteAccess(pathname);

  if (allowedRoles) {
    const userRole = decoded.role.toUpperCase();

    if (!allowedRoles.includes(userRole)) {
      return NextResponse.json(
        { success: false, message: 'Access denied. Insufficient permissions.' },
        { status: 403 },
      );
    }
  }

  // Inject user identity into request headers for downstream route handlers.
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-user-id',   decoded.userId.toString());
  requestHeaders.set('x-user-role', decoded.role.toUpperCase());

  return NextResponse.next({ request: { headers: requestHeaders } });
}

export const config = {
  matcher: [
    '/api/(.*)',
    // Login page — required for the "redirect already-authenticated users
    // away from /login" logic above to ever run. Without this entry that
    // code was dead: this file only runs for paths listed here, and '/login'
    // was never listed, so an already-logged-in user hitting /login just
    // got the login page again instead of being bounced to their dashboard.
    '/login',
    // Admin dashboard
    '/dashboard',
    '/dashboard/(.*)',
    '/users',
    '/reports',
    // Faculty area
    '/faculty/dashboard',
    '/faculty/dashboard/(.*)',
    '/faculty/profile',
    '/faculty/availability',
    // Student area
    '/student/dashboard',
    '/student/dashboard/(.*)',
    '/student/profile',
    '/student/courses',
    // Shared consumer timetable (FACULTY + STUDENT)
    '/timetable',
    '/timetable/(.*)',
  ],
};