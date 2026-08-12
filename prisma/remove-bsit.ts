/**
 * prisma/remove-bsit.ts
 *
 * Companion to seed-bsit.ts. Removes BSIT data cleanly (whether from a
 * completed run or a partial/failed one) so seed-bsit.ts can be re-run
 * from a known-clean state.
 *
 * Guarantees:
 *   - Never touches BSCS/BSSE data, and never touches the shared MATH/ENG/
 *     HUM course rows themselves (only BSIT's CurriculumCourse mappings TO
 *     them, and BSIT's own faculty's FacultyCourseExpertise links to them —
 *     both scoped by BSIT-owned foreign keys, never by course code).
 *   - Every step uses deleteMany with a scoped where clause, not a blanket
 *     delete — safe to run even if some BSIT tables are already empty
 *     (a genuinely partial run, exactly the situation this script exists
 *     to clean up), no P2025 "record not found" errors on a re-run.
 *   - FK-safe order: children deleted before the parents/entities they
 *     reference, mirroring seed-bsit.ts's own creation order in reverse.
 *
 * Run with:
 *   npx tsx prisma/remove-bsit.ts
 */

import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  console.log('🧹  Removing BSIT data (if any exists)…\n');

  const deptIT = await prisma.department.findFirst({ where: { code: 'IT' } });
  const programIT = await prisma.program.findFirst({ where: { code: 'BSIT' } });
  const itBlock = await prisma.building.findFirst({ where: { code: 'ITB' } });

  if (!deptIT && !programIT && !itBlock) {
    console.log('   No BSIT department, program, or building found — nothing to remove. Exiting.');
    return;
  }

  const curriculumIT = programIT
    ? await prisma.curriculum.findFirst({ where: { programId: programIT.programId } })
    : null;

  const bsitSections = curriculumIT
    ? await prisma.section.findMany({ where: { curriculumId: curriculumIT.curriculumId }, select: { sectionId: true } })
    : [];
  const bsitSectionIds = bsitSections.map((s) => s.sectionId);

  const bsitFaculty = deptIT
    ? await prisma.facultyDepartment.findMany({ where: { departmentId: deptIT.departmentId }, select: { facultyId: true } })
    : [];
  const bsitFacultyIds = bsitFaculty.map((f) => f.facultyId);

  const bsitCourses = deptIT
    ? await prisma.course.findMany({ where: { departmentId: deptIT.departmentId }, select: { courseId: true } })
    : [];
  const bsitCourseIds = bsitCourses.map((c) => c.courseId);

  const itRooms = itBlock
    ? await prisma.room.findMany({ where: { buildingId: itBlock.buildingId }, select: { roomId: true } })
    : [];
  const itRoomIds = itRooms.map((r) => r.roomId);

  // ── 1. SectionCourseAssignment — scoped by sectionId, never touches
  //      BSCS/BSSE's own assignment rows for the same shared courseId ──────
  if (bsitSectionIds.length > 0) {
    const r = await prisma.sectionCourseAssignment.deleteMany({ where: { sectionId: { in: bsitSectionIds } } });
    console.log(`   ${r.count} BSIT section-course assignments removed.`);
  }

  // ── 2. Faculty-scoped rows — never touch BSCS/BSSE faculty's own rows ──────
  if (bsitFacultyIds.length > 0) {
    const av = await prisma.facultyAvailability.deleteMany({ where: { facultyId: { in: bsitFacultyIds } } });
    console.log(`   ${av.count} BSIT faculty availability rows removed.`);

    const exp = await prisma.facultyCourseExpertise.deleteMany({ where: { facultyId: { in: bsitFacultyIds } } });
    console.log(`   ${exp.count} BSIT faculty-course expertise rows removed.`);

    const wp = await prisma.facultyWorkloadPolicy.deleteMany({ where: { facultyId: { in: bsitFacultyIds } } });
    console.log(`   ${wp.count} BSIT faculty workload policies removed.`);

    const fd = await prisma.facultyDepartment.deleteMany({ where: { facultyId: { in: bsitFacultyIds } } });
    console.log(`   ${fd.count} BSIT faculty-department links removed.`);

    const facultyUserIds = (
      await prisma.faculty.findMany({ where: { facultyId: { in: bsitFacultyIds } }, select: { userId: true } })
    ).map((f) => f.userId);

    const fac = await prisma.faculty.deleteMany({ where: { facultyId: { in: bsitFacultyIds } } });
    console.log(`   ${fac.count} BSIT faculty records removed.`);

    if (facultyUserIds.length > 0) {
      const usr = await prisma.user.deleteMany({ where: { userId: { in: facultyUserIds } } });
      console.log(`   ${usr.count} BSIT faculty user accounts removed.`);
    }
  }

  // ── 3. Course-scoped rows — BSIT-specific courses only, never shared ones ──
  if (bsitCourseIds.length > 0) {
    const pre = await prisma.coursePrerequisite.deleteMany({
      where: { OR: [{ courseId: { in: bsitCourseIds } }, { prerequisiteCourseId: { in: bsitCourseIds } }] },
    });
    console.log(`   ${pre.count} BSIT course prerequisites removed.`);
  }

  // ── 4. CurriculumCourse — removes BOTH BSIT-specific and shared-course
  //      mappings FOR BSIT, without touching the shared Course rows or
  //      BSCS/BSSE's own CurriculumCourse mappings to those same courses ──
  if (curriculumIT) {
    const cc = await prisma.curriculumCourse.deleteMany({ where: { curriculumId: curriculumIT.curriculumId } });
    console.log(`   ${cc.count} BSIT curriculum-course mappings removed.`);
  }

  // ── 5. Sections ──────────────────────────────────────────────────────────────
  if (curriculumIT) {
    const sec = await prisma.section.deleteMany({ where: { curriculumId: curriculumIT.curriculumId } });
    console.log(`   ${sec.count} BSIT sections removed.`);
  }

  // ── 6. Courses — BSIT-specific (IT-xxx) only; shared MATH/ENG/HUM rows
  //      are never touched, since they belong to deptIT only via THIS
  //      script's own creates, never via departmentId ownership for the
  //      shared rows (those remain owned by BSCS's department) ──────────────
  if (bsitCourseIds.length > 0) {
    const crs = await prisma.course.deleteMany({ where: { courseId: { in: bsitCourseIds } } });
    console.log(`   ${crs.count} BSIT-specific courses removed.`);
  }

  // ── 7. Curriculum, Program, Department ──────────────────────────────────────
  if (curriculumIT) {
    await prisma.curriculum.delete({ where: { curriculumId: curriculumIT.curriculumId } });
    console.log('   BSIT curriculum removed.');
  }
  if (programIT) {
    await prisma.program.delete({ where: { programId: programIT.programId } });
    console.log('   BSIT program removed.');
  }
  if (deptIT) {
    await prisma.department.delete({ where: { departmentId: deptIT.departmentId } });
    console.log('   IT department removed.');
  }

  // ── 8. Rooms, Building ───────────────────────────────────────────────────────
  if (itRoomIds.length > 0) {
    const eq = await prisma.roomEquipment.deleteMany({ where: { roomId: { in: itRoomIds } } });
    console.log(`   ${eq.count} IT Block room-equipment rows removed.`);

    const rm = await prisma.room.deleteMany({ where: { roomId: { in: itRoomIds } } });
    console.log(`   ${rm.count} IT Block rooms removed.`);
  }
  if (itBlock) {
    await prisma.building.delete({ where: { buildingId: itBlock.buildingId } });
    console.log('   IT Block building removed.');
  }

  console.log('\n✅  BSIT cleanup complete. Safe to run prisma/seed-bsit.ts again.');
}

main()
  .catch((e) => {
    console.error('BSIT cleanup failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });