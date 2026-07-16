/**
 * src/lib/analytics.ts
 *
 * Shared helpers for the Phase 24 analytics routes.
 * Imported by both the main sessions endpoint and the CSV export endpoint.
 */

import { Prisma } from '@prisma/client';

// ── Preset resolver ───────────────────────────────────────────────────────────

/**
 * Convert a date-range preset string to a concrete `from` Date.
 * The resulting Date is the start of the lookback window relative to now.
 */
export function resolvePreset(preset: '7d' | '30d' | '90d'): Date {
  const days = preset === '7d' ? 7 : preset === '30d' ? 30 : 90;
  const d    = new Date();
  d.setDate(d.getDate() - days);
  return d;
}

// ── Duration helper ───────────────────────────────────────────────────────────

/**
 * Compute duration in whole seconds from a start/end timestamp pair.
 * Returns null if either timestamp is absent (session was never started
 * or has not yet finished).
 */
export function durationSeconds(
  startedAt:  Date | null,
  finishedAt: Date | null,
): number | null {
  if (startedAt === null || finishedAt === null) return null;
  return Math.round((finishedAt.getTime() - startedAt.getTime()) / 1000);
}

// ── Type-safe orderBy builder ─────────────────────────────────────────────────

/** Sort keys the analytics endpoints accept for SchedulingSession queries. */
export type AnalyticsSortKey =
  | 'createdAt'
  | 'fitnessScore'
  | 'hardViolations'
  | 'softViolations';
// Note: 'finishedAt' (Duration proxy) was intentionally removed.
// Duration is a derived value (finishedAt - startedAt) and cannot be correctly
// represented by finishedAt alone. The Duration column is non-sortable.

export type SortDir = 'asc' | 'desc';

/**
 * Build a fully type-safe Prisma `orderBy` clause for SchedulingSession.
 * Uses a switch statement rather than dynamic property access so TypeScript
 * can verify that every key is a real SchedulingSession field.
 */
export function buildOrderBy(
  sortBy:  AnalyticsSortKey,
  sortDir: SortDir,
): Prisma.SchedulingSessionOrderByWithRelationInput[] {
  switch (sortBy) {
    case 'fitnessScore':   return [{ fitnessScore:   sortDir }, { createdAt: 'desc' }];
    case 'hardViolations': return [{ hardViolations: sortDir }, { createdAt: 'desc' }];
    case 'softViolations': return [{ softViolations: sortDir }, { createdAt: 'desc' }];
    case 'createdAt':
    default:               return [{ createdAt:      sortDir }];
  }
  // Secondary sort by createdAt desc on non-date columns breaks ties
  // consistently so the paginated order is stable across pages.
}

// ── CSV escape helper ─────────────────────────────────────────────────────────

/**
 * Escape a single CSV field value.
 * Wraps in double-quotes and escapes internal double-quotes when the value
 * contains a comma, double-quote, or newline.
 */
export function escapeCsv(
  value: string | number | boolean | null | undefined,
): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}