/**
 * src/app/api/timetable/[termId]/sections/route.ts
 *
 * GET /api/timetable/[termId]/sections
 *
 * Returns the list of sections that have entries in the published
 * timetable for the given term. Used by the consumer timetable page
 * to populate the section selector for STUDENT users.
 *
 * Authorization: covered by '/api/timetable' middleware (ADMIN, FACULTY, STUDENT).
 *
 * Response:
 *   200  { success: true, data: { term, sections: [{ sectionId, label }] } }
 *   404  no published timetable for this term
 */

import { NextRequest, NextResponse } from 'next/server';
import { prisma }                    from '@/lib/prisma';
import { consumerTimetableParamSchema,
         formatZodErrors }           from '@/lib/validation';

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ termId: string }> },
): Promise<NextResponse> {
  try {
    const { termId: rawTermId } = await params;

    const termParsed = consumerTimetableParamSchema.safeParse({ termId: rawTermId });
    if (!termParsed.success) {
      return NextResponse.json(
        { success: false, message: 'Validation failed', errors: formatZodErrors(termParsed.error) },
        { status: 400 },
      );
    }
    const termId = termParsed.data.termId;

    // Resolve termId → published session
    const published = await prisma.publishedTimetable.findUnique({
      where:  { termId },
      select: {
        sessionId: true,
        term:      { select: { termId: true, label: true } },
      },
    });

    if (!published) {
      return NextResponse.json(
        { success: false, message: `No published timetable found for term #${termId}` },
        { status: 404 },
      );
    }

    // Query sections directly, filtered to those with entries in this session.
    // This avoids Prisma's distinct+orderBy-on-relation footgun; ordering is
    // applied to Section fields directly, which Prisma handles correctly.
    const rawSections = await prisma.section.findMany({
      where: {
        timetableEntries: { some: { sessionId: published.sessionId } },
      },
      select: {
        sectionId:      true,
        sectionLabel:   true,
        semesterNumber: true,
        shift:          true,
        curriculum: {
          select: {
            program: {
              select: {
                code:       true,
                department: { select: { departmentId: true, name: true, code: true } },
              },
            },
          },
        },
      },
      orderBy: [
        { semesterNumber: 'asc' },
        { sectionLabel:   'asc' },
      ],
    });

    const sections = rawSections.map((s) => ({
      sectionId:      s.sectionId,
      label:          `${s.curriculum.program.code} — Sem ${s.semesterNumber} ${s.sectionLabel} (${s.shift})`,
      departmentId:   s.curriculum.program.department.departmentId,
      departmentName: s.curriculum.program.department.name,
    }));

    return NextResponse.json({
      success: true,
      data: {
        term:     { termId: published.term.termId, label: published.term.label },
        sections,
      },
    });

  } catch (error) {
    console.error('GET /api/timetable/[termId]/sections error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to fetch sections' },
      { status: 500 },
    );
  }
}