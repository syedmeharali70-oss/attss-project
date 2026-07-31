import { NextResponse }      from 'next/server';
import type { NextRequest }  from 'next/server';
import { verifyToken }       from './lib/auth';
import { getHomeRoute }      from './lib/auth/homeRoutes';

// Routes that do not require authentication
const publicRoutes = [
  '/api/auth/login',
  '/api/auth/logout',
  '/api/auth/register',
  '/api/seed',
  '/api/test-db',
];

// Role-based access map for API routes.
// Keys are matched by prefix using pathname.startsWith().
// Values list the roles permitted to access that prefix.
const routeAccess: Record<string, string[]> = {
  '/api/admin':                  ['ADMIN'],
  '/api/faculty-workload-policy': ['ADMIN'],
  '/api/faculty':                ['ADMIN', 'FACULTY'],
  '/api/student':                ['ADMIN', 'FACULTY', 'STUDENT'],
  '/api/generate':               ['ADMIN'],
  '/api/courses':                ['ADMIN'],
  '/api/rooms':                  ['ADMIN'],
  '/api/sections':               ['ADMIN'],
  '/api/departments':            ['ADMIN'],
  '/api/programs':               ['ADMIN'],
  '/api/buildings':              ['ADMIN'],
  '/api/curricula':              ['ADMIN'],
  '/api/time-slots':             ['ADMIN'],
  '/api/faculty-availability':   ['ADMIN', 'FACULTY'],
  '/api/scheduling-sessions':    ['ADMIN'],
  '/api/timetable':              ['ADMIN', 'FACULTY', 'STUDENT'],
  '/api/timetable-entries':      ['ADMIN'],
  '/api/timetable-staging':      ['ADMIN'],
  '/api/constraint-violations':  ['ADMIN'],
  '/api/published-timetables':   ['ADMIN', 'FACULTY', 'STUDENT'],
  '/api/timetable-versions':     ['ADMIN'],
  '/api/audit-log':              ['ADMIN'],
  '/api/users':                  ['ADMIN'],
  '/api/analytics':              ['ADMIN'],
  '/api/export/session':         ['ADMIN'],
  '/api/export/timetable':       ['ADMIN', 'FACULTY'],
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

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // ── Frontend page protection ─────────────────────────────────────────────
  const cookieToken = request.cookies.get('token')?.value;

  // Redirect logged-in users away from the login page to their home route.
  // Uses the centralized getHomeRoute helper so the destination is always
  // derived from one source of truth.
  if (pathname === '/login' && cookieToken) {
    const decoded = await verifyToken(cookieToken);
    return NextResponse.redirect(
      new URL(getHomeRoute(decoded?.role), request.url),
    );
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
  const isPublicRoute = publicRoutes.some(
    (route) => pathname === route || pathname.startsWith(`${route}/`),
  );

  if (isPublicRoute) {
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

  // Role-based access control for API routes.
  const matchingRoute = Object.entries(routeAccess).find(([route]) =>
    pathname.startsWith(route),
  );

  if (matchingRoute) {
    const [, allowedRoles] = matchingRoute;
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