/**
 * lib/scheduler/utils.ts
 *
 * Pure utility functions for the AUTTSS timetable generator.
 * No database access. No side effects. All functions are deterministic
 * given their inputs (except the random helpers, which use Math.random).
 *
 * Time functions use 24-hour HH:MM strings throughout. The conversion
 * from Prisma @db.Time(0) Date objects happens in loader.ts; utils.ts
 * works only with already-converted strings.
 *
 * ── Milestone 5 cleanup note (Planning redesign) ────────────────────────────
 * roomTypeMatches() and getEntryTypesForCourse() moved here from loader.ts,
 * where they were private (non-exported) functions. preRunValidator.ts had
 * been carrying its own local copies of both — a duplication of scheduler
 * business logic across two files that could silently drift apart. Both
 * loader.ts and preRunValidator.ts now import these from this single
 * shared location. Neither function's behavior changed in the move — see
 * each function's own comment for the exact original source.
 */

import type { SchedulerSlot, RoomType, RoomTypeRequired } from './types';

// ── Time arithmetic ──────────────────────────────────────────────────────────

/**
 * Convert a Prisma @db.Time(0) Date object to "HH:MM" string.
 * Prisma returns TIME fields as Date objects; the time is stored in the
 * UTC component regardless of server timezone (set via setUTCHours in write path).
 */
export function fromTimeDate(d: Date): string {
  const h = String(d.getUTCHours()).padStart(2, '0');
  const m = String(d.getUTCMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}

/**
 * Convert "HH:MM" string to total minutes since midnight.
 * Input must match the regex /^([01]\d|2[0-3]):([0-5]\d)$/.
 */
export function toMins(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

/**
 * Compute duration in minutes between two HH:MM strings.
 * Assumes endTime > startTime (same day).
 */
export function slotDuration(startTime: string, endTime: string): number {
  return toMins(endTime) - toMins(startTime);
}

/**
 * Returns true if the two time intervals [s1, e1) and [s2, e2) overlap.
 * All arguments are minutes since midnight.
 * Adjacent intervals (e1 === s2) do NOT overlap.
 */
export function timeRangesOverlap(
  s1: number, e1: number,
  s2: number, e2: number,
): boolean {
  return s1 < e2 && e1 > s2;
}

/**
 * Returns true if two slots occur on the same day and have overlapping
 * time ranges. Used by the fitness function to detect double-booking.
 */
export function slotsOverlap(a: SchedulerSlot, b: SchedulerSlot): boolean {
  if (a.dayOfWeek !== b.dayOfWeek) return false;
  return timeRangesOverlap(
    toMins(a.startTime), toMins(a.endTime),
    toMins(b.startTime), toMins(b.endTime),
  );
}

/**
 * Returns true if slot B immediately follows slot A on the same day
 * (consecutive, no gap between them). Used for the avoid_consecutive
 * soft constraint evaluation.
 */
export function areSlotsConsecutive(a: SchedulerSlot, b: SchedulerSlot): boolean {
  if (a.dayOfWeek !== b.dayOfWeek) return false;
  const aEnd   = toMins(a.endTime);
  const bStart = toMins(b.startTime);
  return aEnd === bStart;
}

// ── Slot matching ─────────────────────────────────────────────────────────────

/**
 * Returns true if the slot's durationMins matches the required duration.
 * The generator should only place a schedulable unit in a slot whose duration
 * matches the CourseSessionRule.durationMins exactly.
 * This is filtered at candidate-precomputation time in loader.ts.
 */
export function slotMatchesDuration(slot: SchedulerSlot, durationMins: number): boolean {
  return slot.durationMins === durationMins;
}

// ── Random helpers ────────────────────────────────────────────────────────────

/**
 * Return a random integer in [0, max).
 * NOT cryptographically secure — used only for GA operators.
 */
export function randomInt(max: number): number {
  return Math.floor(Math.random() * max);
}

/**
 * Return a random element from a non-empty array.
 * Caller must ensure the array is non-empty.
 */
export function randomFrom<T>(arr: readonly T[]): T {
  return arr[randomInt(arr.length)];
}

/**
 * Shuffle an array in place using Fisher-Yates algorithm.
 * Returns the same array (mutated).
 */
export function shuffleInPlace<T>(arr: T[]): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Return true with probability `rate`. Used for crossover and mutation decisions.
 */
export function withProbability(rate: number): boolean {
  return Math.random() < rate;
}

// ── Array utilities ───────────────────────────────────────────────────────────

/**
 * Split an array into chunks of at most `size` elements.
 * Used by writer.ts for batched createMany() calls on large entry sets.
 */
export function chunk<T>(arr: T[], size: number): T[][] {
  const result: T[][] = [];
  for (let i = 0; i < arr.length; i += size) {
    result.push(arr.slice(i, i + size));
  }
  return result;
}

/**
 * Return the minimum value in a non-empty number array.
 * Named explicitly to avoid confusion with Math.min spread for large arrays.
 */
export function arrayMin(values: number[]): number {
  return values.reduce((acc, v) => (v < acc ? v : acc), values[0]);
}

/**
 * Return the index of the element with the minimum value in a number array.
 */
export function argMin(values: number[]): number {
  let minIdx = 0;
  let minVal = values[0];
  for (let i = 1; i < values.length; i++) {
    if (values[i] < minVal) {
      minVal = values[i];
      minIdx = i;
    }
  }
  return minIdx;
}

// ── Composite key helpers ────────────────────────────────────────────────────

/**
 * Build the CourseSessionRule lookup key from a course's characteristics and
 * the entry type being scheduled.
 * Matches the @@unique([courseType, creditTheory, creditLab, entryType]) constraint.
 */
export function ruleKey(
  courseType:   string,
  creditTheory: number,
  creditLab:    number,
  entryType:    string,
): string {
  return `${courseType}:${creditTheory}:${creditLab}:${entryType}`;
}

/**
 * Build a stable SchedulableUnit ID from its component parts.
 * Format: `${assignmentId}:${entryType}:${sessionIndex}`
 * The sessionIndex (0-based) distinguishes multiple sessions of the same type.
 */
export function schedulableUnitId(
  assignmentId: number,
  entryType:    string,
  sessionIndex: number,
): string {
  return `${assignmentId}:${entryType}:${sessionIndex}`;
}

// ── Room / course-rule matching (moved here from loader.ts — Milestone 5) ────

/**
 * Returns true if a room's actual type satisfies a course's roomTypeRequired.
 * 'any' matches all room types (including 'auditorium', which has no direct
 * RoomTypeRequired value of its own).
 *
 * Moved verbatim from loader.ts's private roomTypeMatches() — same two
 * lines, same behavior. loader.ts and preRunValidator.ts both import this
 * single copy now instead of each carrying their own.
 */
export function roomTypeMatches(required: RoomTypeRequired, actual: RoomType): boolean {
  if (required === 'any') return true;
  return (required as string) === (actual as string);
}

/**
 * Returns { required, optional } entry type lists for a given CourseType.
 *
 * REQUIRED entry types will throw SchedulerInputError if no CourseSessionRule exists.
 * OPTIONAL entry types are silently skipped if no rule is found (e.g. tutorial
 * sessions are configured per-course, not mandatory).
 *
 * pure_theory:   required=['theory']         optional=['tutorial']
 * hybrid:        required=['theory','lab']   optional=[]
 * pure_practical:required=['lab']            optional=[]
 * short_course:  required=['theory']         optional=[]
 *
 * Moved verbatim from loader.ts's private getEntryTypesForCourse() — same
 * switch statement, same cases, same default. The SchedulerInputError
 * mentioned above is thrown by the CALLER (loader.ts) when a required
 * entry type has no matching rule — this function itself never throws;
 * it only returns which entry types are required vs optional.
 */
export function getEntryTypesForCourse(courseType: string): {
  required: Array<'theory' | 'lab' | 'tutorial'>;
  optional: Array<'theory' | 'lab' | 'tutorial'>;
} {
  switch (courseType) {
    case 'pure_theory':    return { required: ['theory'],        optional: ['tutorial'] };
    case 'hybrid':         return { required: ['theory', 'lab'], optional: [] };
    case 'pure_practical': return { required: ['lab'],           optional: [] };
    case 'short_course':   return { required: ['theory'],        optional: [] };
    default:               return { required: ['theory'],        optional: [] };
  }
}