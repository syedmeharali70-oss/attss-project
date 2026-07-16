/**
 * src/lib/analyticsDateHelpers.ts
 *
 * Datetime conversion helpers shared across Phase 24 analytics components.
 * Mirrors the helpers established in the Phase 28E audit log page.
 */

/**
 * Convert a datetime-local string ("2025-07-11T09:14") to a UTC ISO 8601
 * string. new Date() treats the input as local browser time.
 */
export function localToISO(local: string): string {
  return new Date(local).toISOString();
}

/**
 * Convert a UTC ISO 8601 string to the "YYYY-MM-DDTHH:mm" format required
 * by <input type="datetime-local">.
 * Uses local-time getters (not toISOString()) so the value displays in the
 * browser's local timezone, matching what the user originally entered.
 */
export function isoToLocal(iso: string): string {
  const d   = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    d.getFullYear()       + "-" +
    pad(d.getMonth() + 1) + "-" +
    pad(d.getDate())      + "T" +
    pad(d.getHours())     + ":" +
    pad(d.getMinutes())
  );
}

/**
 * Format a UTC ISO string for display in tables.
 * Returns a short "DD MMM YYYY, HH:mm" string in the browser's local timezone.
 */
export function formatDisplayDate(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    day:    "numeric",
    month:  "short",
    year:   "numeric",
    hour:   "2-digit",
    minute: "2-digit",
  });
}

/**
 * Format a duration in seconds to a human-readable string.
 * e.g. 3725 → "1h 2m 5s", 90 → "1m 30s", 45 → "45s"
 */
export function formatDuration(seconds: number | null): string {
  if (seconds === null) return "—";
  // Explicit 0 check: a zero-second run is meaningful and should display as "0s",
  // not fall through to the seconds < 60 branch (which would produce "0s" anyway
  // but without the intent being obvious to future readers).
  if (seconds === 0)    return "0s";
  if (seconds < 60)    return `${seconds}s`;
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  if (h > 0) return `${h}h ${m}m ${s}s`;
  return s > 0 ? `${m}m ${s}s` : `${m}m`;
}