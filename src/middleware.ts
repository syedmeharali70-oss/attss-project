import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { verifyToken } from './lib/auth';

// Public API routes
const publicRoutes = ['/api/auth/login', '/api/seed', '/api/test-db', '/api/auth/register'];

// Role-based access map for APIs (Strict Uppercase Mapping)
const routeAccess: Record<string, string[]> = {
  '/api/admin': ['ADMIN'],
  '/api/departments': ['ADMIN'],
  '/api/programs':    ['ADMIN'],
  '/api/curricula': ['ADMIN'],
  '/api/courses': ['ADMIN'],
  '/api/curriculum-courses': ['ADMIN'],
  '/api/faculty': ['ADMIN', 'FACULTY'],
  '/api/faculty-course-expertise': ['ADMIN'],
  '/api/buildings': ['ADMIN'],
  '/api/rooms': ['ADMIN'],
  '/api/sections': ['ADMIN'],
  '/api/course-session-rules': ['ADMIN'],
  '/api/academic-terms': ['ADMIN'],
  '/api/time-slots': ['ADMIN'],
  '/api/faculty-availability': ['ADMIN'],
  '/api/course-prerequisites': ['ADMIN'],
  '/api/scheduling-sessions': ['ADMIN'],
  '/api/soft-constraint-configs': ['ADMIN'],
  '/api/section-course-assignments': ['ADMIN'],
  '/api/timetable-result': ['ADMIN'],
  '/api/timetable-entries': ['ADMIN'],
  '/api/timetable-staging': ['ADMIN'],
  '/api/constraint-violations': ['ADMIN'],
  '/api/published-timetables':  ['ADMIN'],
  '/api/export/session': ['ADMIN'],
  '/api/export/timetable':  ['ADMIN', 'FACULTY'],
  '/api/timetable-versions': ['ADMIN'],
  '/api/audit-log': ['ADMIN'],
  '/api/analytics': ['ADMIN'],
  '/api/student': ['ADMIN', 'FACULTY', 'STUDENT'],
  '/api/generate': ['ADMIN'],
  '/api/timetable': ['ADMIN', 'FACULTY', 'STUDENT'],
};

// 🎯 STANDARD CHANGE: Function named exactly 'middleware' for Next.js engine detection
export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // ==========================================
  // 🛡️ PART 1: FRONTEND PAGES PROTECTION (Jark / Back Button Fix)
  // ==========================================
  const cookieToken = request.cookies.get('token')?.value;

  // Check 1: Agar user logged in hai aur LOGIN page par wapas jaane ki koshish kare
  if (pathname === '/login' && cookieToken) {
    return NextResponse.redirect(new URL('/dashboard', request.url));
  }

  // Check 2: Agar user logged in NAHI hai aur DASHBOARD pages access karne ki koshish kare
  if (pathname.startsWith('/dashboard') && !cookieToken) {
    return NextResponse.redirect(new URL('/login', request.url));
  }

  // Frontend pages check se agar nikal gaya hai aur API nahi hai toh aage barhne do
  if (!pathname.startsWith('/api')) {
    return NextResponse.next();
  }

  // ==========================================
  // 🔒 PART 2: BACKEND API PROTECTION
  // ==========================================
  const isPublicRoute = publicRoutes.some(route => 
    pathname === route || pathname.startsWith(`${route}/`)
  );

  if (isPublicRoute) {
    return NextResponse.next();
  }

  const authHeader = request.headers.get('authorization');
  const token = authHeader?.startsWith('Bearer ') ? authHeader.split(' ')[1] : null;

  if (!token) {
    return NextResponse.json(
      { success: false, message: 'Authentication required' },
      { status: 401 }
    );
  }

  const decoded = await verifyToken(token);
  if (!decoded) {
    return NextResponse.json(
      { success: false, message: 'Invalid or expired token' },
      { status: 401 }
    );
  }

  const matchingRoute = Object.entries(routeAccess).find(([route]) => 
    pathname.startsWith(route)
  );

  const requiredRoles = matchingRoute?.[1];

  // 🎯 FIX: Added .toUpperCase() so it seamlessly cross-matches DB values with routeAccess
  if (requiredRoles && !requiredRoles.includes(decoded.role.toUpperCase())) {
    return NextResponse.json(
      { success: false, message: `Access denied. ${decoded.role} not allowed here.` },
      { status: 403 }
    );
  }

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-user-id', decoded.userId.toString());
  requestHeaders.set('x-user-role', decoded.role);

  return NextResponse.next({
    request: { headers: requestHeaders },
  });
}

// ==========================================
// ⚙️ PART 3: CONFIG MATCHER
// ==========================================
export const config = {
  matcher: [
    '/api/:path*',      
    '/login',           
    '/dashboard/:path*' 
  ],
};

console.log("MIDDLEWARE SECRET:", process.env.JWT_SECRET);  