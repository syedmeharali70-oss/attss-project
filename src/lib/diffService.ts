/**
 * src/lib/diffService.ts
 *
 * Pure service layer for Milestone 27E timetable version diff.
 * Contains no HTTP primitives (NextRequest / NextResponse).
 * The API route handles parameter validation and HTTP response shaping.
 *
 * Milestone 27E scope:
 *   diffVersions — compare two TimetableVersion snapshots and return a
 *   structured diff: entries only in A, entries only in B, entries in both
 *   but with different facultyId / roomId / slotId.
 *
 * Architecture notes:
 *   TimetableVersionEntry stores FK values only (no denormalised display fields).
 *   This service joins through the dimension tables (faculty, rooms, time_slots,
 *   sections, courses) to produce display-ready data in a single query per
 *   version, matching the Phase 22 consumer endpoint join pattern.
 *
 *   entryId on TimetableVersionEntry is a plain INT (not a FK) — it identifies
 *   the logical timetable entry the snapshot row was copied from, enabling the
 *   diff join: entries with the same entryId across two versions represent the
 *   same logical assignment.
 *
 *   This is a read-only operation. No transaction is required.
 */

import { prisma }         from '@/lib/prisma';
import { VersionServiceError } from '@/lib/versionService';
import {
  type EntryType,
  type RoomType,
  type CourseType,
  type DayOfWeek,
  type Shift,
} from '@prisma/client';

// ── Display types ──────────────────────────────────────────────────────────────

/** Resolved faculty display fields. */
interface FacultyDisplay {
  facultyId:    number;
  fullName:     string;
  employeeCode: string;
}

/** Resolved room display fields. */
interface RoomDisplay {
  roomId:     number;
  roomNumber: string;
  roomType:   RoomType;
  building:   { code: string; name: string };
}

/** Resolved time slot display fields. */
interface SlotDisplay {
  slotId:       number;
  dayOfWeek:    DayOfWeek;
  startTime:    Date;
  endTime:      Date;
  durationMins: number;
}

/** Resolved section display fields. */
interface SectionDisplay {
  sectionId:      number;
  sectionLabel:   string;
  semesterNumber: number;
  shift:          Shift;
}

/** Resolved course display fields. */
interface CourseDisplay {
  courseId:   number;
  code:       string;
  name:       string;
  courseType: CourseType;
}

// ── Diff entry types ──────────────────────────────────────────────────────────

/**
 * A single entry present in only one of the two versions.
 * Contains the full resolved assignment for display.
 */
export interface DiffOnlyEntry {
  entryId:          number;
  entryType:        EntryType;
  isOverride:       boolean;
  isManuallyEdited: boolean;
  section:          SectionDisplay;
  course:           CourseDisplay;
  faculty:          FacultyDisplay;
  room:             RoomDisplay;
  slot:             SlotDisplay;
}

/**
 * Represents a field that changed between version A and version B.
 * `before` is the value in version A; `after` is the value in version B.
 */
export interface ChangedField<T> {
  before: T;
  after:  T;
}

/**
 * An entry present in both versions but with at least one mutable field changed.
 * Stable fields (sectionId, courseId, entryType) are shown once.
 * Changed fields (faculty, room, slot) show before/after.
 */
export interface DiffChangedEntry {
  entryId:          number;
  entryType:        EntryType;
  isOverride:       boolean;
  section:          SectionDisplay;
  course:           CourseDisplay;
  /** Populated when facultyId differs between A and B. */
  faculty:          ChangedField<FacultyDisplay> | null;
  /** Populated when roomId differs between A and B. */
  room:             ChangedField<RoomDisplay> | null;
  /** Populated when slotId differs between A and B. */
  slot:             ChangedField<SlotDisplay> | null;
}

/** Version metadata included in the diff response for display. */
export interface VersionMeta {
  versionId:     number;
  versionNumber: number;
  label:         string;
  description:   string | null;
  createdAt:     Date;
  entryCount:    number;
}

/** Complete result returned by diffVersions. */
export interface DiffResult {
  versionA: VersionMeta;
  versionB: VersionMeta;
  /** Entries present in A but absent in B. */
  onlyInA:  DiffOnlyEntry[];
  /** Entries present in B but absent in A. */
  onlyInB:  DiffOnlyEntry[];
  /** Entries present in both with at least one mutable field changed. */
  changed:  DiffChangedEntry[];
  /** Entries present in both with identical values (informational). */
  unchangedCount: number;
}

// ── Internal row shape from Prisma query ──────────────────────────────────────

/** Full shape returned by the TimetableVersionEntry findMany with all joins. */
interface VersionEntryRow {
  entryId:          number;
  entryType:        EntryType;
  isOverride:       boolean;
  isManuallyEdited: boolean;
  facultyId:        number;
  roomId:           number;
  slotId:           number;
  section: {
    sectionId:      number;
    sectionLabel:   string;
    semesterNumber: number;
    shift:          Shift;
  };
  course: {
    courseId:   number;
    code:       string;
    name:       string;
    courseType: CourseType;
  };
  faculty: {
    facultyId:    number;
    fullName:     string;
    employeeCode: string;
  };
  room: {
    roomId:     number;
    roomNumber: string;
    roomType:   RoomType;
    building: { code: string; name: string };
  };
  slot: {
    slotId:       number;
    dayOfWeek:    DayOfWeek;
    startTime:    Date;
    endTime:      Date;
    durationMins: number;
  };
}

// ── Select shape (reused for both A and B queries) ────────────────────────────

const ENTRY_SELECT = {
  entryId:          true,
  entryType:        true,
  isOverride:       true,
  isManuallyEdited: true,
  facultyId:        true,
  roomId:           true,
  slotId:           true,
  section: {
    select: {
      sectionId:      true,
      sectionLabel:   true,
      semesterNumber: true,
      shift:          true,
    },
  },
  course: {
    select: {
      courseId:   true,
      code:       true,
      name:       true,
      courseType: true,
    },
  },
  faculty: {
    select: {
      facultyId:    true,
      fullName:     true,
      employeeCode: true,
    },
  },
  room: {
    select: {
      roomId:     true,
      roomNumber: true,
      roomType:   true,
      building: { select: { code: true, name: true } },
    },
  },
  slot: {
    select: {
      slotId:       true,
      dayOfWeek:    true,
      startTime:    true,
      endTime:      true,
      durationMins: true,
    },
  },
} as const;

// ── Helpers ───────────────────────────────────────────────────────────────────

function toOnlyEntry(row: VersionEntryRow): DiffOnlyEntry {
  return {
    entryId:          row.entryId,
    entryType:        row.entryType,
    isOverride:       row.isOverride,
    isManuallyEdited: row.isManuallyEdited,
    section:          row.section,
    course:           row.course,
    faculty:          row.faculty,
    room:             row.room,
    slot:             row.slot,
  };
}

// ── Service ───────────────────────────────────────────────────────────────────

/**
 * diffVersions
 *
 * Compares two TimetableVersion snapshots and returns a structured diff.
 *
 * Algorithm:
 *   1. Load version A metadata — verify it exists.
 *   2. Load version B metadata — verify it exists.
 *   3. Validate both versions belong to the same term (cross-term diff rejected).
 *   4. Load all TimetableVersionEntry rows for version A with dimension joins.
 *   5. Load all TimetableVersionEntry rows for version B with dimension joins.
 *   6. Index both sets by entryId.
 *   7. Compute three buckets:
 *        onlyInA:  entryId in A but not in B
 *        onlyInB:  entryId in B but not in A
 *        changed:  entryId in both but facultyId, roomId, or slotId differs
 *   8. Count unchanged entries (in both, values identical).
 *   9. Return the structured DiffResult.
 *
 * Error codes thrown as VersionServiceError:
 *   400 — versionIdA === versionIdB (self-diff)
 *   404 — version A not found
 *   404 — version B not found
 *   409 — versions belong to different terms (cross-term diff rejected)
 *
 * @throws VersionServiceError
 */
export async function diffVersions(
  versionIdA: number,
  versionIdB: number,
): Promise<DiffResult> {

  // ── Guard: self-diff ────────────────────────────────────────────────────────
  if (versionIdA === versionIdB) {
    throw new VersionServiceError(
      'The two version IDs are identical. A version cannot be compared with itself.',
      400,
    );
  }

  // ── 1. Load version A metadata ──────────────────────────────────────────────
  const versionA = await prisma.timetableVersion.findUnique({
    where:  { versionId: versionIdA },
    select: {
      versionId: true, versionNumber: true, label: true,
      description: true, createdAt: true, entryCount: true, termId: true,
    },
  });
  if (!versionA) {
    throw new VersionServiceError(`Version #${versionIdA} not found.`, 404);
  }

  // ── 2. Load version B metadata ──────────────────────────────────────────────
  const versionB = await prisma.timetableVersion.findUnique({
    where:  { versionId: versionIdB },
    select: {
      versionId: true, versionNumber: true, label: true,
      description: true, createdAt: true, entryCount: true, termId: true,
    },
  });
  if (!versionB) {
    throw new VersionServiceError(`Version #${versionIdB} not found.`, 404);
  }

  // ── 3. Cross-term guard ─────────────────────────────────────────────────────
  // Versions from different terms cannot be meaningfully compared — their
  // entries reference different sessions and different sets of sections and courses.
  if (versionA.termId !== versionB.termId) {
    throw new VersionServiceError(
      `Version #${versionIdA} belongs to term #${versionA.termId} and ` +
      `version #${versionIdB} belongs to term #${versionB.termId}. ` +
      'Cross-term version comparison is not supported.',
      409,
    );
  }

  // ── 4. Load version A entries ───────────────────────────────────────────────
  const entriesA = await prisma.timetableVersionEntry.findMany({
    where:  { versionId: versionIdA },
    select: ENTRY_SELECT,
  }) as VersionEntryRow[];

  // ── 5. Load version B entries ───────────────────────────────────────────────
  const entriesB = await prisma.timetableVersionEntry.findMany({
    where:  { versionId: versionIdB },
    select: ENTRY_SELECT,
  }) as VersionEntryRow[];

  // ── 6. Index both by entryId ────────────────────────────────────────────────
  const mapA = new Map<number, VersionEntryRow>();
  const mapB = new Map<number, VersionEntryRow>();
  for (const e of entriesA) mapA.set(e.entryId, e);
  for (const e of entriesB) mapB.set(e.entryId, e);

  // ── 7. Compute diff buckets ─────────────────────────────────────────────────
  const onlyInA:  DiffOnlyEntry[]    = [];
  const onlyInB:  DiffOnlyEntry[]    = [];
  const changed:  DiffChangedEntry[] = [];
  let   unchangedCount               = 0;

  // Walk A — find entries only in A and entries changed between A and B.
  for (const [entryId, rowA] of mapA) {
    const rowB = mapB.get(entryId);

    if (!rowB) {
      // Entry exists in A but not in B.
      onlyInA.push(toOnlyEntry(rowA));
      continue;
    }

    // Entry exists in both — check the three mutable fields.
    const facultyChanged = rowA.facultyId !== rowB.facultyId;
    const roomChanged    = rowA.roomId    !== rowB.roomId;
    const slotChanged    = rowA.slotId    !== rowB.slotId;

    if (!facultyChanged && !roomChanged && !slotChanged) {
      unchangedCount++;
      continue;
    }

    changed.push({
      entryId,
      entryType:  rowA.entryType,
      isOverride: rowA.isOverride,
      section:    rowA.section,
      course:     rowA.course,
      faculty:    facultyChanged
        ? { before: rowA.faculty, after: rowB.faculty }
        : null,
      room:       roomChanged
        ? { before: rowA.room, after: rowB.room }
        : null,
      slot:       slotChanged
        ? { before: rowA.slot, after: rowB.slot }
        : null,
    });
  }

  // Walk B — find entries only in B (those not in A).
  for (const [entryId, rowB] of mapB) {
    if (!mapA.has(entryId)) {
      onlyInB.push(toOnlyEntry(rowB));
    }
  }

  // ── 8. Sort all buckets by entryId ASC for deterministic output ─────────────
  // Map iteration is insertion-order stable, but explicit sorting guarantees
  // identical request → identical JSON ordering regardless of DB row return order.
  onlyInA.sort((a, b) => a.entryId - b.entryId);
  onlyInB.sort((a, b) => a.entryId - b.entryId);
  changed.sort((a, b) => a.entryId - b.entryId);

  // ── 9. Build and return result ──────────────────────────────────────────────
  return {
    versionA: {
      versionId:     versionA.versionId,
      versionNumber: versionA.versionNumber,
      label:         versionA.label,
      description:   versionA.description,
      createdAt:     versionA.createdAt,
      entryCount:    versionA.entryCount,
    },
    versionB: {
      versionId:     versionB.versionId,
      versionNumber: versionB.versionNumber,
      label:         versionB.label,
      description:   versionB.description,
      createdAt:     versionB.createdAt,
      entryCount:    versionB.entryCount,
    },
    onlyInA,
    onlyInB,
    changed,
    unchangedCount,
  };
}