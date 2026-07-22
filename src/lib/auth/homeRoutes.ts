/**
 * src/lib/auth/homeRoutes.ts
 *
 * Single source of truth for the post-login home route of each role.
 *
 * Import this wherever a role-based redirect is needed:
 *   - middleware.ts        (login redirect, unauthorized redirect)
 *   - page.tsx guards     (client-side belt-and-suspenders check)
 *   - future navigation   (breadcrumbs, "go home" links, etc.)
 *
 * Adding a new role or changing a home route requires editing only this file.
 *
 * NOTE: This module must remain free of Next.js runtime imports so it can
 * be safely imported by both middleware (Edge runtime) and client components.
 */

// ── Role type ─────────────────────────────────────────────────────────────────

/** Canonical uppercase role strings used throughout the project. */
export type AppRole = "ADMIN" | "FACULTY" | "STUDENT";

// ── Home route map ────────────────────────────────────────────────────────────

/**
 * Maps each role to its dedicated home (landing) route.
 * All values are absolute paths suitable for use in Next.js redirects.
 */
export const HOME_ROUTES: Record<AppRole, string> = {
  ADMIN:   "/dashboard",
  FACULTY: "/faculty/dashboard",
  STUDENT: "/student/dashboard",
} as const;

// ── Helper ────────────────────────────────────────────────────────────────────

/**
 * Returns the home route for the given role string.
 * Accepts any casing (uppercase, lowercase, mixed) and falls back to
 * the login page when the role is unknown or absent.
 *
 * @example
 *   getHomeRoute("ADMIN")   // "/dashboard"
 *   getHomeRoute("faculty") // "/faculty/dashboard"
 *   getHomeRoute(undefined) // "/login"
 */
export function getHomeRoute(role: string | null | undefined): string {
  if (!role) return "/login";
  const upper = role.toUpperCase() as AppRole;
  return HOME_ROUTES[upper] ?? "/login";
}