/**
 * src/app/api/sections/clone-for-term/route.ts
 *
 * POST /api/sections/clone-for-term
 *
 * Creates a new set of Section rows for a target academic term by copying
 * an existing source term's sections. The source term's sections are never
 * modified, updated, or moved — this endpoint only ever INSERTs new rows.
 *
 * ── Design intent ─────────────────────────────────────────────────────────────
 * Sections are term-specific: a section belongs to exactly one term, and
 * historical scheduling data (SectionCourseAssignment, TimetableEntry, past
 * SchedulingSessions) depends on that term's sections staying exactly as they
 * were. Initializing a new term therefore means creating a fresh, independent
 * set of Section rows for it — never repointing existing rows at a different
 * term. This mirrors the same principle already established for
 * SchedulingSession itself: see /api/scheduling-sessions/clone, which clones
 * SectionCourseAssignment rows into an existing target session without ever
 * touching the source session's rows.
 *
 * ── Why this requires uq_section to include termId ────────────────────────────
 * Section's previous unique constraint was
 * (curriculumId, semesterNumber, sectionLabel) — without termId. Since the
 * same curriculum is reused across terms, cloning "Semester 1 Section A"
 * forward to a new term would collide with the original term's row on that
 * exact key. The constraint was widened to
 * (curriculumId, semesterNumber, sectionLabel, termId) specifically to make
 * this endpoint possible without breaking the existing per-curriculum
 * uniqueness rule within any single term.
 *
 * ── Duplicate-cloning prevention ───────────────────────────────────────────────
 * If the target term already has ANY Section rows, this endpoint refuses to
 * run (409) rather than risk cloning twice into the same term. An admin who
 * wants to re-run this needs to first confirm the target term should be
 * empty — this endpoint does not delete or overwrite anything.
 *
 * ── What is copied ─────────────────────────────────────────────────────────────
 * curriculumId, semesterNumber, sectionLabel, shift, enrollmentCount, isActive.
 * termId is set to the target term for every new row. Nothing else is
 * copied — sectionId, createdAt are naturally fresh; source rows are never
 * read for anything beyond these fields.
 */

import { NextRequest, NextResponse } from 'next/server';
import { prisma }                    from '@/lib/prisma';
import { writeAuditLog }             from '@/lib/auditService';
import { sectionCloneForTermSchema, formatZodErrors } from '@/lib/validation';

export async function POST(request: NextRequest): Promise<NextResponse> {
  try {
    // ── 1. Extract authenticated userId ───────────────────────────────────
    const rawUserId = request.headers.get('x-user-id');
    const userId    = rawUserId ? parseInt(rawUserId, 10) : NaN;
    if (!rawUserId || isNaN(userId)) {
      return NextResponse.json(
        { success: false, message: 'Authentication required' },
        { status: 401 },
      );
    }

    // ── 2. Parse and validate request body ────────────────────────────────
    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      return NextResponse.json(
        { success: false, message: 'Request body must be valid JSON' },
        { status: 400 },
      );
    }

    const parsed = sectionCloneForTermSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, message: 'Validation failed', errors: formatZodErrors(parsed.error) },
        { status: 400 },
      );
    }

    const { sourceTermId, targetTermId } = parsed.data;

    // ── 3. Verify both terms exist ──────────────────────────────────────────
    const [sourceTerm, targetTerm] = await Promise.all([
      prisma.academicTerm.findUnique({
        where:  { termId: sourceTermId },
        select: { termId: true, label: true },
      }),
      prisma.academicTerm.findUnique({
        where:  { termId: targetTermId },
        select: { termId: true, label: true },
      }),
    ]);

    if (!sourceTerm) {
      return NextResponse.json(
        { success: false, message: `Source academic term #${sourceTermId} not found` },
        { status: 404 },
      );
    }
    if (!targetTerm) {
      return NextResponse.json(
        { success: false, message: `Target academic term #${targetTermId} not found` },
        { status: 404 },
      );
    }

    // ── 4. Duplicate-cloning prevention ─────────────────────────────────────
    // If the target term already has any sections at all, refuse — this
    // endpoint never overwrites or merges, only inserts into an empty term.
    const existingTargetSectionCount = await prisma.section.count({
      where: { termId: targetTermId },
    });
    if (existingTargetSectionCount > 0) {
      return NextResponse.json(
        {
          success: false,
          message: `Target term "${targetTerm.label}" already has ${existingTargetSectionCount} section(s). ` +
                    `Sections can only be cloned into a term with none.`,
        },
        { status: 409 },
      );
    }

    // ── 5. Load source sections, then create target sections in one transaction ──
    const result = await prisma.$transaction(async (tx) => {
      const sourceSections = await tx.section.findMany({
        where:  { termId: sourceTermId },
        select: {
          curriculumId:    true,
          semesterNumber:  true,
          sectionLabel:    true,
          shift:           true,
          enrollmentCount: true,
          isActive:        true,
        },
      });

      if (sourceSections.length === 0) {
        return { sectionsCloned: 0 };
      }

      await tx.section.createMany({
        data: sourceSections.map((s) => ({
          curriculumId:    s.curriculumId,
          semesterNumber:  s.semesterNumber,
          sectionLabel:    s.sectionLabel,
          shift:           s.shift,
          enrollmentCount: s.enrollmentCount,
          isActive:        s.isActive,
          termId:          targetTermId,
        })),
      });

      return { sectionsCloned: sourceSections.length };
    });

    if (result.sectionsCloned === 0) {
      return NextResponse.json(
        { success: false, message: `Source term "${sourceTerm.label}" has no sections to clone` },
        { status: 404 },
      );
    }

    // Best-effort audit write — after the primary transaction commits.
    await writeAuditLog({
      entityType:  'academic_term',
      entityId:    targetTermId,
      action:      'clone',
      performedBy: userId,
      termId:      targetTermId,
      metadata:    { sourceTermId, targetTermId, sectionsCloned: result.sectionsCloned },
    });

    return NextResponse.json({
      success: true,
      data: {
        sourceTermId,
        targetTermId,
        sectionsCloned: result.sectionsCloned,
      },
    });
  } catch (error) {
    console.error('Clone sections for term error:', error);
    return NextResponse.json(
      { success: false, message: 'An unexpected error occurred while cloning sections' },
      { status: 500 },
    );
  }
}