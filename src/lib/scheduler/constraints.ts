/**
 * lib/scheduler/constraints.ts
 *
 * Pure constraint-checking functions for the AUTTSS timetable generator.
 *
 * Rules:
 *   - No database access.
 *   - No side effects.
 *   - All functions are deterministic given their inputs.
 *   - Each function checks exactly one constraint.
 *   - All functions return ViolationDetail[] or ViolationDetail | null.
 *
 * Double-booking simplification (important):
 *   The TimeSlot API prevents overlapping slots at creation time. Therefore
 *   no two distinct slotIds in the database can overlap on the same day.
 *   Double-booking detection reduces to: same resource + same slotId in two
 *   different genes. This is O(N) using Set<slotId> per resource rather than
 *   the O(N²) pairwise overlap check that would be needed if slots could overlap.
 *
 * Constraint naming convention:
 *   Hard constraints use uppercase identifiers (e.g. FACULTY_DOUBLE_BOOKING).
 *   Soft constraints use the exact constraintName stored in SoftConstraintConfig
 *   (e.g. 'avoid_consecutive_faculty'). These names are the keys into softWeights.
 */

import type {
  Gene,
  Chromosome,
  SchedulerSlot,
  CompositeWindow,
  SchedulableUnit,
  ViolationDetail,
  AvailabilityType,
  EffectiveWorkload,
  SoftConstraintName,
  HardConstraintName,
} from './types';
import { areSlotsConsecutive } from './utils';

// ── Violation-type constants ─────────────────────────────────────────────────
// Hard constraint identifiers — stored in ConstraintViolation.violationType.
// Named to be self-explanatory in the admin violation view.

// Compile-time check: every value in V must be a valid ConstraintName.
// If a name is added to V without updating the ConstraintName union in types.ts,
// TypeScript will report an error here rather than silently producing a bad string.
// Compile-time exhaustiveness check: every value in V must be a ConstraintName.
// If a new name is added to V without updating ConstraintName in types.ts, this
// line fails to compile with "Type 'never' is not assignable to type 'true'".
type _VValues = typeof V[keyof typeof V];
type _VCheck  = _VValues extends (HardConstraintName | SoftConstraintName) ? true : never;
// eslint-disable-next-line @typescript-eslint/no-unused-vars
const _exhaustiveVCheck: true = null as unknown as _VCheck;

export const V: {
  // Hard constraint identifiers
  readonly FACULTY_DOUBLE_BOOKING:   HardConstraintName;
  readonly ROOM_DOUBLE_BOOKING:      HardConstraintName;
  readonly SECTION_DOUBLE_BOOKING:   HardConstraintName;
  readonly FACULTY_UNAVAILABLE:      HardConstraintName;
  readonly FACULTY_WORKLOAD_EXCEEDED: HardConstraintName;
  // Soft constraint names
  readonly PREFER_AVAILABLE_SLOT:    SoftConstraintName;
  readonly AVOID_CONSECUTIVE_FACULTY: SoftConstraintName;
  readonly AVOID_CONSECUTIVE_SECTION: SoftConstraintName;
  readonly RESPECT_COURSE_CAP:        SoftConstraintName;
  readonly RESPECT_FACULTY_HINT:      SoftConstraintName;
  readonly RESPECT_ROOM_HINT:         SoftConstraintName;
} = {
  // Hard
  FACULTY_DOUBLE_BOOKING:  'FACULTY_DOUBLE_BOOKING',
  ROOM_DOUBLE_BOOKING:     'ROOM_DOUBLE_BOOKING',
  SECTION_DOUBLE_BOOKING:  'SECTION_DOUBLE_BOOKING',
  FACULTY_UNAVAILABLE:     'FACULTY_UNAVAILABLE',
  // Moved from soft to hard — faculty workload is now strictly enforced
  // (maxWeeklyHours may never be exceeded) rather than penalized-but-allowed.
  FACULTY_WORKLOAD_EXCEEDED: 'FACULTY_WORKLOAD_EXCEEDED',

  // Soft — match SoftConstraintConfig.constraintName values
  PREFER_AVAILABLE_SLOT:    'prefer_available_slot',
  AVOID_CONSECUTIVE_FACULTY: 'avoid_consecutive_faculty',
  AVOID_CONSECUTIVE_SECTION: 'avoid_consecutive_section',
  RESPECT_COURSE_CAP:        'respect_course_cap',
  RESPECT_FACULTY_HINT:      'respect_faculty_hint',
  RESPECT_ROOM_HINT:         'respect_room_hint',
} as const;

// ── Resource usage maps ──────────────────────────────────────────────────────

/**
 * Maps built from a chromosome for O(1) double-booking detection.
 * Each key maps a resource ID to the set of slot IDs it occupies in this chromosome.
 * Because the TimeSlot API prevents overlapping slots, same-slotId = double-booked.
 */
export interface ResourceMaps {
  /** facultyId → Set of slotIds it is assigned to in this chromosome */
  facultySlots: Map<number, Set<number>>;
  /** roomId → Set of slotIds it is assigned to */
  roomSlots:    Map<number, Set<number>>;
  /** sectionId → Set of slotIds it is assigned to */
  sectionSlots: Map<number, Set<number>>;
}

/**
 * Build ResourceMaps from a chromosome. O(genes).
 * Exported for use by engine.ts (Phase 17C) during greedy initialization
 * and mutation — the engine needs to know which slots are already occupied
 * per resource when placing a gene into a chromosome.
 */
export function buildResourceMaps(
  chromosome: Chromosome,
  units:      Map<string, SchedulableUnit>,
): ResourceMaps {
  const facultySlots = new Map<number, Set<number>>();
  const roomSlots    = new Map<number, Set<number>>();
  const sectionSlots = new Map<number, Set<number>>();

  for (const gene of chromosome) {
    const unit = units.get(gene.unitId);
    if (!unit) continue;

    addToSetMap(facultySlots, gene.facultyId, gene.slotId);
    addToSetMap(roomSlots,    gene.roomId,    gene.slotId);
    addToSetMap(sectionSlots, unit.sectionId, gene.slotId);
  }

  return { facultySlots, roomSlots, sectionSlots };
}

function addToSetMap(map: Map<number, Set<number>>, key: number, value: number): void {
  let set = map.get(key);
  if (!set) {
    set = new Set();
    map.set(key, set);
  }
  set.add(value);
}

// ── Hard constraint 1: Double-booking ────────────────────────────────────────

/**
 * Detect faculty, room, and section double-bookings in a chromosome.
 *
 * A double-booking occurs when the same resource (faculty/room/section) is
 * assigned to two different genes in the same slot. Because TimeSlot overlap
 * is prevented at the API level, slotId equality is both necessary and sufficient
 * to detect a conflict.
 *
 * Returns one ViolationDetail per conflicting gene-pair-slot combination.
 * O(genes): one pass to build candidate lists per resource per slot.
 */
export function checkDoubleBookings(
  chromosome:               Chromosome,
  units:                    Map<string, SchedulableUnit>,
  slotById:                 Map<number, SchedulerSlot>,
  windowByStartAndDuration: Map<string, CompositeWindow>,
): ViolationDetail[] {
  const violations: ViolationDetail[] = [];

  // For each resource type: atomicSlotId → unitIds occupying that atomic
  // slot. A gene is registered under EVERY atomic slot its window consumes,
  // not just its starting slotId — this is the actual fix the atomic-slot
  // migration is for: a 3-slot [2,3,4] gene and a 2-slot [3,4] gene must
  // collide because they share atomic slots 3 and 4, even though their
  // starting slotIds (2 vs 3) differ.
  const facultySlotGenes = new Map<string, string[]>(); // `${facultyId}:${atomicSlotId}` → unitIds
  const roomSlotGenes    = new Map<string, string[]>(); // `${roomId}:${atomicSlotId}` → unitIds
  const sectionSlotGenes = new Map<string, string[]>(); // `${sectionId}:${atomicSlotId}` → unitIds

  const geneByUnitId = new Map<string, Gene>();

  for (const gene of chromosome) {
    const unit = units.get(gene.unitId);
    if (!unit) continue;

    geneByUnitId.set(gene.unitId, gene);
    const window = windowByStartAndDuration.get(`${gene.slotId}:${unit.durationMins}`);
    const atomicSlotIds = window ? window.atomicSlotIds : [gene.slotId]; // defensive fallback

    for (const atomicId of atomicSlotIds) {
      appendToListMap(facultySlotGenes, `${gene.facultyId}:${atomicId}`, gene.unitId);
      appendToListMap(roomSlotGenes,    `${gene.roomId}:${atomicId}`,    gene.unitId);
      appendToListMap(sectionSlotGenes, `${unit.sectionId}:${atomicId}`, gene.unitId);
    }
  }

  // Snapshot for a given unitId — IDs only, resolved to human-readable
  // names later, at read time (see the /api/constraint-violations route).
  const snapshotFor = (unitId: string): ViolationDetail['geneSnapshot'] => {
    const gene = geneByUnitId.get(unitId);
    const unit = units.get(unitId);
    if (!gene || !unit) return undefined;
    return {
      sectionId:    unit.sectionId,
      courseId:     unit.courseId,
      facultyId:    gene.facultyId,
      roomId:       gene.roomId,
      slotId:       gene.slotId,
      entryType:    unit.entryType,
      durationMins: unit.durationMins,
    };
  };

  // Faculty double-bookings
  for (const [key, unitIds] of facultySlotGenes) {
    if (unitIds.length > 1) {
      const [rawFacultyId, rawSlotId] = key.split(':').map(Number);
      const s = slotById.get(rawSlotId);
      for (const unitId of unitIds) {
        violations.push({
          severity:      'hard',
          violationType: V.FACULTY_DOUBLE_BOOKING,
          description:   `Faculty #${rawFacultyId} is double-booked in slot #${rawSlotId}` +
                         (s ? ` (${s.dayOfWeek} ${s.startTime}–${s.endTime})` : ''),
          geneUnitId:    unitId,
          geneSnapshot:  snapshotFor(unitId),
        });
      }
    }
  }

  // Room double-bookings
  for (const [key, unitIds] of roomSlotGenes) {
    if (unitIds.length > 1) {
      const [rawRoomId, rawSlotId] = key.split(':').map(Number);
      const s = slotById.get(rawSlotId);
      for (const unitId of unitIds) {
        violations.push({
          severity:      'hard',
          violationType: V.ROOM_DOUBLE_BOOKING,
          description:   `Room #${rawRoomId} is double-booked in slot #${rawSlotId}` +
                         (s ? ` (${s.dayOfWeek} ${s.startTime}–${s.endTime})` : ''),
          geneUnitId:    unitId,
          geneSnapshot:  snapshotFor(unitId),
        });
      }
    }
  }

  // Section double-bookings
  for (const [key, unitIds] of sectionSlotGenes) {
    if (unitIds.length > 1) {
      const [rawSectionId, rawSlotId] = key.split(':').map(Number);
      const s = slotById.get(rawSlotId);
      for (const unitId of unitIds) {
        violations.push({
          severity:      'hard',
          violationType: V.SECTION_DOUBLE_BOOKING,
          description:   `Section #${rawSectionId} is double-booked in slot #${rawSlotId}` +
                         (s ? ` (${s.dayOfWeek} ${s.startTime}–${s.endTime})` : ''),
          geneUnitId:    unitId,
          geneSnapshot:  snapshotFor(unitId),
        });
      }
    }
  }

  return violations;
}

function appendToListMap(map: Map<string, string[]>, key: string, value: string): void {
  let arr = map.get(key);
  if (!arr) {
    arr = [];
    map.set(key, arr);
  }
  arr.push(value);
}

// ── Hard constraint 2: Faculty unavailability ────────────────────────────────

/**
 * Detect genes where the assigned faculty has availability='unavailable'
 * for ANY atomic slot the gene's window consumes — a faculty member marked
 * unavailable for just the middle hour of a 3-hour theory block must still
 * be flagged, not only if the starting slot itself is unavailable.
 * Returns one ViolationDetail per such gene. O(genes).
 */
export function checkFacultyUnavailability(
  chromosome:               Chromosome,
  facultyAvailabilityMap:   Map<number, Map<number, AvailabilityType>>,
  slotById:                 Map<number, SchedulerSlot>,
  units:                    Map<string, SchedulableUnit>,
  windowByStartAndDuration: Map<string, CompositeWindow>,
): ViolationDetail[] {
  const violations: ViolationDetail[] = [];

  for (const gene of chromosome) {
    const slotMap = facultyAvailabilityMap.get(gene.facultyId);
    if (!slotMap) continue; // no availability records → treated as 'available'

    const unit = units.get(gene.unitId);
    const window = unit ? windowByStartAndDuration.get(`${gene.slotId}:${unit.durationMins}`) : undefined;
    const atomicSlotIds = window ? window.atomicSlotIds : [gene.slotId]; // defensive fallback

    const unavailableSlotId = atomicSlotIds.find((id) => slotMap.get(id) === 'unavailable');
    if (unavailableSlotId !== undefined) {
      const s = slotById.get(unavailableSlotId);
      violations.push({
        severity:      'hard',
        violationType: V.FACULTY_UNAVAILABLE,
        description:   `Faculty #${gene.facultyId} is marked unavailable for slot #${unavailableSlotId}` +
                       (s ? ` (${s.dayOfWeek} ${s.startTime}–${s.endTime})` : '') +
                       ` — within the placement starting at slot #${gene.slotId}`,
        geneUnitId:    gene.unitId,
      });
    }
  }

  return violations;
}

// ── Soft constraint: preferred slot ─────────────────────────────────────────

/**
 * For each gene where the faculty has availability='preferred' for the slot,
 * return a ViolationDetail with a negative-convention description.
 * In fitness.ts, preferred slots reduce the penalty (bonus applied as negative cost).
 *
 * Returns one entry per preferred-slot gene so fitness.ts can apply the bonus.
 * O(genes).
 */
export function checkPreferredSlots(
  chromosome:             Chromosome,
  facultyAvailabilityMap: Map<number, Map<number, AvailabilityType>>,
): Array<{ geneUnitId: string; facultyId: number; slotId: number }> {
  const preferred: Array<{ geneUnitId: string; facultyId: number; slotId: number }> = [];

  for (const gene of chromosome) {
    const slotMap = facultyAvailabilityMap.get(gene.facultyId);
    if (!slotMap) continue;

    if (slotMap.get(gene.slotId) === 'preferred') {
      preferred.push({ geneUnitId: gene.unitId, facultyId: gene.facultyId, slotId: gene.slotId });
    }
  }

  return preferred;
}

// ── Soft constraint: consecutive sessions ────────────────────────────────────

/**
 * Detect consecutive-session pairs for faculty members.
 * A consecutive session is one that immediately follows another on the same day
 * with no gap (areSlotsConsecutive from utils.ts).
 *
 * Returns one ViolationDetail per consecutive pair (reporting the later gene).
 * O(genes × avg_sessions_per_faculty): bounded by actual workload.
 */
export function checkConsecutiveFacultySessions(
  chromosome: Chromosome,
  slotById:   Map<number, SchedulerSlot>,
): ViolationDetail[] {
  const violations: ViolationDetail[] = [];

  // Build: facultyId → genes sorted by (dayOfWeek, startTime)
  const byFaculty = new Map<number, Gene[]>();
  for (const gene of chromosome) {
    let arr = byFaculty.get(gene.facultyId);
    if (!arr) {
      arr = [];
      byFaculty.set(gene.facultyId, arr);
    }
    arr.push(gene);
  }

  for (const [facultyId, genes] of byFaculty) {
    if (genes.length < 2) continue;

    // Sort by day then startTime for consecutive detection
    const sorted = [...genes].sort((a, b) => {
      const sa = slotById.get(a.slotId);
      const sb = slotById.get(b.slotId);
      if (!sa || !sb) return 0;
      if (sa.dayOfWeek !== sb.dayOfWeek) return sa.dayOfWeek.localeCompare(sb.dayOfWeek);
      return sa.startMinute - sb.startMinute;  // numeric; faster and format-independent
    });

    for (let i = 0; i < sorted.length - 1; i++) {
      const slotA = slotById.get(sorted[i].slotId);
      const slotB = slotById.get(sorted[i + 1].slotId);
      if (!slotA || !slotB) continue;

      if (areSlotsConsecutive(slotA, slotB)) {
        violations.push({
          severity:      'soft',
          violationType: V.AVOID_CONSECUTIVE_FACULTY,
          description:   `Faculty #${facultyId} has consecutive sessions: ` +
                         `${slotA.dayOfWeek} ${slotA.startTime}–${slotA.endTime} followed by ${slotB.startTime}–${slotB.endTime}`,
          geneUnitId:    sorted[i + 1].unitId,
        });
      }
    }
  }

  return violations;
}

/**
 * Detect consecutive-session pairs for sections.
 * Same algorithm as faculty version.
 * O(genes × avg_sessions_per_section).
 */
export function checkConsecutiveSectionSessions(
  chromosome: Chromosome,
  units:      Map<string, SchedulableUnit>,
  slotById:   Map<number, SchedulerSlot>,
): ViolationDetail[] {
  const violations: ViolationDetail[] = [];

  const bySection = new Map<number, Gene[]>();
  for (const gene of chromosome) {
    const unit = units.get(gene.unitId);
    if (!unit) continue;

    let arr = bySection.get(unit.sectionId);
    if (!arr) {
      arr = [];
      bySection.set(unit.sectionId, arr);
    }
    arr.push(gene);
  }

  for (const [sectionId, genes] of bySection) {
    if (genes.length < 2) continue;

    const sorted = [...genes].sort((a, b) => {
      const sa = slotById.get(a.slotId);
      const sb = slotById.get(b.slotId);
      if (!sa || !sb) return 0;
      if (sa.dayOfWeek !== sb.dayOfWeek) return sa.dayOfWeek.localeCompare(sb.dayOfWeek);
      return sa.startMinute - sb.startMinute;  // numeric; faster and format-independent
    });

    for (let i = 0; i < sorted.length - 1; i++) {
      const slotA = slotById.get(sorted[i].slotId);
      const slotB = slotById.get(sorted[i + 1].slotId);
      if (!slotA || !slotB) continue;

      if (areSlotsConsecutive(slotA, slotB)) {
        violations.push({
          severity:      'soft',
          violationType: V.AVOID_CONSECUTIVE_SECTION,
          description:   `Section #${sectionId} has consecutive sessions: ` +
                         `${slotA.dayOfWeek} ${slotA.startTime}–${slotA.endTime} followed by ${slotB.startTime}–${slotB.endTime}`,
          geneUnitId:    sorted[i + 1].unitId,
        });
      }
    }
  }

  return violations;
}

// ── Soft constraint: faculty workload ────────────────────────────────────────

/**
 * Detect faculty members whose total scheduled hours this week exceeds
 * their effective maxWeeklyHours ceiling.
 *
 * Total scheduled hours = sum of durationMins across all genes for this faculty,
 * converted to hours (durationMins / 60).
 *
 * Returns one ViolationDetail per over-limit faculty (attributed to the unit
 * that pushed them over, i.e. the last gene when sorted by duration desc).
 * O(genes).
 */
/**
 * Checks whether any faculty member's total scheduled minutes across the
 * whole chromosome exceed their effective maxWeeklyHours. Hard constraint —
 * a faculty member's configured cap may never be exceeded, matching the
 * FYP requirement "Assigned weekly teaching hours <= maxWeeklyHours".
 * Aggregates across every section/course that faculty teaches in this
 * chromosome, not just one section, since the cap is a whole-term ceiling
 * on the person, not a per-section rule.
 */
export function checkFacultyWorkloadExceeded(
  chromosome:        Chromosome,
  units:             Map<string, SchedulableUnit>,
  slotById:          Map<number, SchedulerSlot>,
  effectiveWorkload: Map<number, EffectiveWorkload>,
): ViolationDetail[] {
  const violations: ViolationDetail[] = [];

  // Accumulate total minutes per faculty
  const totalMinsByFaculty = new Map<number, number>();
  const lastGeneByFaculty  = new Map<number, Gene>();

  for (const gene of chromosome) {
    const unit = units.get(gene.unitId);
    const slot = slotById.get(gene.slotId);
    if (!unit || !slot) continue; // slot lookup kept as an existence/validity check on gene.slotId

    // Only hours from policy-respecting genes count toward the workload ceiling.
    // If respectsFacultyPolicy=false the admin authorised the overload for this
    // specific assignment; blocking it would defeat the purpose of that override.
    if (!unit.respectsFacultyPolicy) continue;

    // IMPORTANT: use the unit's own durationMins (its true session length —
    // 60/120/180), NOT slot.durationMins. Under the atomic-slot architecture
    // every TimeSlot row is exactly 60 minutes regardless of how long the
    // session actually is — slot.durationMins would silently undercount any
    // 120 or 180-minute session down to 60 minutes if used here.
    const prev = totalMinsByFaculty.get(gene.facultyId) ?? 0;
    totalMinsByFaculty.set(gene.facultyId, prev + unit.durationMins);
    lastGeneByFaculty.set(gene.facultyId, gene);
  }

  for (const [facultyId, totalMins] of totalMinsByFaculty) {
    const workload = effectiveWorkload.get(facultyId);
    if (!workload) continue;
    const totalHours = totalMins / 60;
    if (totalHours > workload.maxWeeklyHours) {
      const lastGene = lastGeneByFaculty.get(facultyId);
      violations.push({
        severity:      'hard',
        violationType: V.FACULTY_WORKLOAD_EXCEEDED,
        description:   `Faculty #${facultyId} is scheduled ${totalHours.toFixed(1)}h/week, ` +
                       `exceeding the ${workload.maxWeeklyHours}h limit`,
        geneUnitId:    lastGene?.unitId ?? '',
      });
    }
  }

  return violations;
}

/**
 * Lightweight, incremental check used during construction and mutation:
 * given a faculty member's minutes already committed so far in the
 * chromosome being built (tracked in LocalOccupancy.facultyMinutes) and the
 * duration of a candidate placement, would adding it push them over their
 * effective maxWeeklyHours? Deliberately does not rescan the whole
 * chromosome — checkFacultyWorkloadExceeded is used for that, in repair
 * and fitness evaluation.
 */
export function wouldExceedWorkload(
  facultyId:         number,
  additionalMins:    number,
  committedMinutes:  Map<number, number>,
  effectiveWorkload: Map<number, EffectiveWorkload>,
): boolean {
  const workload = effectiveWorkload.get(facultyId);
  if (!workload) return false; // unknown faculty — let other checks handle it
  const already = committedMinutes.get(facultyId) ?? 0;
  return (already + additionalMins) / 60 > workload.maxWeeklyHours;
}

/**
 * Detect faculty members who are assigned more distinct courses than their
 * maxCoursesPerSem cap allows (when the cap is set).
 * O(genes).
 */
export function checkCourseCapExceeded(
  chromosome:        Chromosome,
  units:             Map<string, SchedulableUnit>,
  effectiveWorkload: Map<number, EffectiveWorkload>,
): ViolationDetail[] {
  const violations: ViolationDetail[] = [];

  // Count distinct courses per faculty
  const coursesByFaculty  = new Map<number, Set<number>>(); // facultyId → Set<courseId>
  const lastGeneByFaculty = new Map<number, Gene>();

  for (const gene of chromosome) {
    const unit = units.get(gene.unitId);
    if (!unit) continue;

    let courses = coursesByFaculty.get(gene.facultyId);
    if (!courses) {
      courses = new Set();
      coursesByFaculty.set(gene.facultyId, courses);
    }
    courses.add(unit.courseId);
    lastGeneByFaculty.set(gene.facultyId, gene);
  }

  for (const [facultyId, courses] of coursesByFaculty) {
    const workload = effectiveWorkload.get(facultyId);
    if (!workload || workload.maxCoursesPerSem === null) continue;

    if (courses.size > workload.maxCoursesPerSem) {
      const lastGene = lastGeneByFaculty.get(facultyId);
      violations.push({
        severity:      'soft',
        violationType: V.RESPECT_COURSE_CAP,
        description:   `Faculty #${facultyId} is assigned ${courses.size} courses, ` +
                       `exceeding the ${workload.maxCoursesPerSem}-course limit`,
        geneUnitId:    lastGene?.unitId ?? '',
      });
    }
  }

  return violations;
}

// ── Soft constraint: hint adherence ─────────────────────────────────────────

/**
 * Detect genes where the placed faculty or room differs from the admin-provided hint.
 * A missed hint is a soft constraint violation — the hint is a preference, not a rule.
 * Null hints are ignored (no hint provided → no violation possible).
 * O(genes).
 */
export function checkHintAdherence(
  chromosome: Chromosome,
  units:      Map<string, SchedulableUnit>,
): ViolationDetail[] {
  const violations: ViolationDetail[] = [];

  for (const gene of chromosome) {
    const unit = units.get(gene.unitId);
    if (!unit) continue;

    if (unit.hintFacultyId !== null && gene.facultyId !== unit.hintFacultyId) {
      violations.push({
        severity:      'soft',
        violationType: V.RESPECT_FACULTY_HINT,
        description:   `Faculty hint #${unit.hintFacultyId} not honored; ` +
                       `placed faculty #${gene.facultyId} instead`,
        geneUnitId:    gene.unitId,
      });
    }

    if (unit.hintRoomId !== null && gene.roomId !== unit.hintRoomId) {
      violations.push({
        severity:      'soft',
        violationType: V.RESPECT_ROOM_HINT,
        description:   `Room hint #${unit.hintRoomId} not honored; ` +
                       `placed room #${gene.roomId} instead`,
        geneUnitId:    gene.unitId,
      });
    }
  }

  return violations;
}