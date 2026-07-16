/**
 * src/lib/dashboard/dashboardHelpers.ts
 *
 * Pure formatting utilities for the Dashboard Overview feature.
 * No React, no fetch — safe to import in any environment.
 */

/**
 * Convert an ISO 8601 timestamp to a human-readable relative label.
 * Examples: "just now", "5m ago", "2h ago", "3d ago".
 */
export function formatRelativeTime(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const m      = Math.floor(diffMs / 60_000);
  if (m < 1)  return "just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

/**
 * Format a date string for brief human display.
 * Example: "Jul 11, 2025".
 */
export function formatShortDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, {
    month: "short",
    day:   "numeric",
    year:  "numeric",
  });
}