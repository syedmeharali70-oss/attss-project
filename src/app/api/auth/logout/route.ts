import { NextResponse } from "next/server";

/**
 * POST /api/auth/logout
 *
 * Clears the HttpOnly `token` cookie that was set by the login route.
 *
 * Why this is necessary:
 *   The login route stores the JWT in an HttpOnly cookie so middleware can
 *   verify it server-side. HttpOnly cookies cannot be deleted by the client
 *   via document.cookie. Only a server response with Set-Cookie: Max-Age=0
 *   can remove them.
 *
 *   Without this, clearing localStorage and redirecting to /login has no
 *   effect — middleware reads the cookie, sees a valid JWT, and immediately
 *   redirects the user back to their dashboard.
 *
 * Cookie attributes must match those used at login exactly (same name,
 * path, and sameSite) so the browser replaces the existing cookie.
 */
export async function POST() {
  const response = NextResponse.json({ success: true });

  response.cookies.set("token", "", {
    httpOnly: true,
    secure:   process.env.NODE_ENV === "production",
    sameSite: "strict",
    maxAge:   0,
    path:     "/",
  });

  return response;
}