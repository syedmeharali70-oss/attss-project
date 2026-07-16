/**
 * src/lib/dashboard/dashboardApi.ts
 *
 * Client-side data-fetching service for the Dashboard Overview page.
 *
 * All seven endpoints are fired in a single Promise.allSettled call so
 * a slow or failing endpoint never blocks the rest of the dashboard.
 * Each section receives its own nullable result and renders its own
 * empty/error state independently.
 *
 * Types live in ./types.ts; formatting helpers live in ./dashboardHelpers.ts.
 * This module is intentionally free of React — it is pure fetch logic
 * and can be tested in isolation without a DOM.
 */

// Re-export types so existing callers that import from dashboardApi continue
// to work without modification.
export type {
  DashboardSession,
  DashboardPublishedTimetable,
  DashboardAuditItem,
  DashboardData,
} from "@/lib/dashboard/types";

// Re-export helpers so existing callers that import from dashboardApi continue
// to work without modification.
export {
  formatRelativeTime,
  formatShortDate,
} from "@/lib/dashboard/dashboardHelpers";

import type {
  DashboardSession,
  DashboardPublishedTimetable,
  DashboardAuditItem,
  DashboardData,
} from "@/lib/dashboard/types";

// ── Auth helper ───────────────────────────────────────────────────────────────

/**
 * Returns the auth headers expected by every AUTTSS API route.
 * Reads the JWT cookie and role from localStorage — safe to call
 * only inside useEffect or event handlers (never during SSR).
 */
export function getDashboardAuthHeaders(): Record<string, string> {
  if (typeof window === "undefined") return {};
  const match = document.cookie.match(new RegExp("(^| )token=([^;]+)"));
  const token  = match ? match[2] : "";
  const role   = localStorage.getItem("role") || "ADMIN";
  return {
    "Content-Type": "application/json",
    Authorization:  `Bearer ${token}`,
    "x-user-role":  role,
  };
}

// ── Internal parse helpers ────────────────────────────────────────────────────

/**
 * Extract an item count from a standard { success, data: T[] } envelope.
 * Returns null on any failure so callers can show "—" rather than crashing.
 */
async function parseCount(
  result: PromiseSettledResult<Response>,
): Promise<number | null> {
  if (result.status === "rejected") return null;
  try {
    const json = await result.value.json() as Record<string, unknown>;
    if (json.success && Array.isArray(json.data)) return json.data.length;
    return null;
  } catch {
    return null;
  }
}

/**
 * Extract a typed array from a standard { success, data: T[] } envelope.
 * Returns [] on any failure so callers can show an empty state.
 */
async function parseArray<T>(
  result: PromiseSettledResult<Response>,
): Promise<T[]> {
  if (result.status === "rejected") return [];
  try {
    const json = await result.value.json() as Record<string, unknown>;
    if (json.success && Array.isArray(json.data)) return json.data as T[];
    return [];
  } catch {
    return [];
  }
}

/**
 * Extract audit log items from the paginated audit-log envelope:
 * { success, data: { items: T[], total, page, pageSize, totalPages } }
 */
async function parseAuditItems(
  result: PromiseSettledResult<Response>,
): Promise<DashboardAuditItem[]> {
  if (result.status === "rejected") return [];
  try {
    const json = await result.value.json() as Record<string, unknown>;
    if (!json.success) return [];
    const data = json.data as Record<string, unknown> | undefined;
    if (data && Array.isArray(data.items)) return data.items as DashboardAuditItem[];
    return [];
  } catch {
    return [];
  }
}

// ── Public API ────────────────────────────────────────────────────────────────

/**
 * Fetch all data required by the Dashboard Overview page in one
 * parallel round-trip. Each slot is independently fault-tolerant:
 * a failure in one endpoint never prevents the rest from rendering.
 */
export async function fetchDashboardData(
  headers: Record<string, string>,
): Promise<DashboardData> {
  const [
    coursesRes,
    facultyRes,
    roomsRes,
    sectionsRes,
    sessionsRes,
    publishedRes,
    auditRes,
  ] = await Promise.allSettled([
    fetch("/api/courses",              { headers }),
    fetch("/api/faculty",              { headers }),
    fetch("/api/rooms",                { headers }),
    fetch("/api/sections",             { headers }),
    fetch("/api/scheduling-sessions",  { headers }),
    fetch("/api/published-timetables", { headers }),
    fetch("/api/audit-log?pageSize=5", { headers }),
  ]);

  const [
    courseCount,
    facultyCount,
    roomCount,
    sectionCount,
    sessions,
    published,
    recentActivity,
  ] = await Promise.all([
    parseCount(coursesRes),
    parseCount(facultyRes),
    parseCount(roomsRes),
    parseCount(sectionsRes),
    parseArray<DashboardSession>(sessionsRes),
    parseArray<DashboardPublishedTimetable>(publishedRes),
    parseAuditItems(auditRes),
  ]);

  return {
    courseCount,
    facultyCount,
    roomCount,
    sectionCount,
    sessions,
    published,
    recentActivity,
  };
}