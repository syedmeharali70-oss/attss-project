/**
 * src/lib/auth/logout.ts
 *
 * Shared logout logic — calls the logout endpoint, clears the display-cache
 * keys written by dashboard_layout on each mount, and redirects to /login.
 *
 * Extracted so every place that can trigger a logout (AppSidebar's logout
 * button, the header UserMenu dropdown) uses the exact same sequence
 * instead of each maintaining its own copy.
 */

import type { useRouter } from "next/navigation";

type Router = ReturnType<typeof useRouter>;

export async function performLogout(router: Router): Promise<void> {
  try {
    await fetch("/api/auth/logout", {
      method:      "POST",
      credentials: "include",
    });
  } catch {
    // Network error — proceed with cleanup regardless.
  }
  localStorage.removeItem("role");
  localStorage.removeItem("name");
  localStorage.removeItem("email");
  router.replace("/login");
}