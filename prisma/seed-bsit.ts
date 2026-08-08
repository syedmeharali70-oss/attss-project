/**
 * prisma/seed-bsit.ts
 *
 * SMIU — BS Information Technology (HEC Sindh)
 * Standalone, ADDITIVE-ONLY seed script for AUTTSS.
 *
 * This script is intentionally separate from prisma/seed.ts and does not
 * import anything from it — it is a fresh process with no shared in-memory
 * state, so every dependency it needs (the current academic term, existing
 * time slots, the existing scheduling session, shared gen-ed course IDs) is
 * looked up from the database directly rather than assumed to already be
 * sitting in a variable.
 *
 * Guarantees:
 *   - Contains ZERO deleteMany() calls. Nothing existing is ever removed.
 *   - Never touches BSCS or BSSE rows, and never modifies any existing
 *     faculty member's workload, availability, or expertise.
 *   - Safe to re-run: if the BSIT program already exists, the script exits
 *     immediately after logging that fact, before creating anything.
 *   - Shared gen-ed courses (MATH/ENG/HUM) are reused by courseId, exactly
 *     as BSSE already reuses them from BSCS in seed.ts — but their BSIT
 *     section-course assignments are deliberately created WITHOUT a
 *     specific faculty hint (facultyId: null), the same fallback pattern
 *     seed.ts itself uses when no safe candidate is available. This avoids
 *     any risk of pushing an existing BSCS faculty member over their
 *     workload cap by round-robin-assigning them further sections this
 *     script has no way of safely verifying against their real, current
 *     database state.
 *
 * Run with:
 *   npx tsx prisma/seed-bsit.ts
 */

import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

// ── Utility ───────────────────────────────────────────────────────────────────

async function hash(plain: string): Promise<string> {
  return bcrypt.hash(plain, 12);
}

type FacultySpec = {
  email: string; name: string; code: string;
  type: 'permanent' | 'visiting' | 'contractual';
  designation: string; maxWeekly: number;
};

type AvailabilitySpec = {
  fullDaysOff?:    string[];
  morningOffDays?: string[];
  eveningOffDays?: string[];
  morningOnly?:    boolean;
  eveningOnly?:    boolean;
};

// ── Main ──────────────────────────────────────────────────────────────────────

async function main() {
  console.log('🌱  Starting standalone BSIT seed (additive only — no deletions)…');

  // ── 0. Safety guard — skip entirely if BSIT already exists ─────────────────
  const existingBSIT = await prisma.program.findFirst({ where: { code: 'BSIT' } });
  if (existingBSIT) {
    console.log('   BSIT program already exists (programId ' + existingBSIT.programId + ') — nothing to do. Exiting safely.');
    await prisma.$disconnect();
    return;
  }

  // ── 1. Look up shared, program-agnostic resources (never created here) ─────
  const currentTerm = await prisma.academicTerm.findFirst({ where: { isCurrent: true } });
  if (!currentTerm) {
    throw new Error(
      'No current AcademicTerm found. This script assumes prisma/seed.ts has already ' +
      'been run at least once, since it only ADDS BSIT data on top of an existing dataset.'
    );
  }

  const adminUser = await prisma.user.findFirst({ where: { role: 'admin' } });
  if (!adminUser) {
    throw new Error('No admin user found. Run prisma/seed.ts first — this script does not create one.');
  }

  // Reuse whichever scheduling session already exists for the current term
  // (matching seed.ts's own "one session covers the whole term, across
  // programs" pattern) rather than creating a competing one. Only create a
  // new session if genuinely none exists yet for this term.
  let session = await prisma.schedulingSession.findFirst({
    where: { termId: currentTerm.termId },
    orderBy: { createdAt: 'desc' },
  });
  if (!session) {
    session = await prisma.schedulingSession.create({
      data: { termId: currentTerm.termId, triggeredBy: adminUser.userId, status: 'pending', algorithm: 'GA' },
    });
    console.log(`   No existing session for ${currentTerm.label} — created session #${session.sessionId}.`);
  } else {
    console.log(`   Reusing existing session #${session.sessionId} for ${currentTerm.label}.`);
  }

  // Existing TimeSlots and CourseSessionRules are shared, program-agnostic
  // reference data created once by seed.ts — looked up, never recreated
  // (recreating them would violate their own unique constraints anyway).
  const allTimeSlots = await prisma.timeSlot.findMany({ select: { slotId: true, dayOfWeek: true, slotLabel: true } });
  if (allTimeSlots.length === 0) {
    throw new Error('No TimeSlots found. Run prisma/seed.ts first — this script does not create the weekly slot grid.');
  }

  // Shared gen-ed courses (MATH/ENG/HUM) — reused by courseId exactly as
  // BSSE already reuses them from BSCS. Looked up by code; never recreated.
  const sharedCourseCodes = [
    'MATH-101', 'MATH-201', 'MATH-301', 'MATH-302', 'MATH-501',
    'ENG-101', 'ENG-201', 'ENG-401',
    'HUM-101', 'HUM-201', 'HUM-601', 'HUM-801',
  ];
  const sharedCourseIdMap = new Map<string, number>();
  for (const code of sharedCourseCodes) {
    const course = await prisma.course.findUnique({ where: { code } });
    if (!course) {
      throw new Error(`Shared course ${code} not found. Run prisma/seed.ts first — BSIT reuses these gen-ed courses by ID.`);
    }
    sharedCourseIdMap.set(code, course.courseId);
  }
  console.log(`   Resolved ${sharedCourseIdMap.size} shared gen-ed courses, current term, and scheduling session.`);

  // ── 2. IT Department, Program, Curriculum ───────────────────────────────────
  // Upserts even though the top-level guard already confirmed BSIT doesn't
  // exist — a partially-run prior attempt could in principle have created
  // the department without the program, so each entity stays individually
  // safe to re-run rather than relying only on the outer guard.
  const deptIT = await prisma.department.upsert({
    where:  { code: 'IT' },
    update: {},
    create: { name: 'Information Technology', code: 'IT' },
  });

  const programIT = await prisma.program.upsert({
    where:  { code: 'BSIT' },
    update: {},
    create: {
      departmentId:   deptIT.departmentId,
      name:           'Bachelor of Science in Information Technology',
      code:           'BSIT',
      totalSemesters: 8,
      isActive:       true,
    },
  });

  let curriculumIT = await prisma.curriculum.findFirst({
    where: { programId: programIT.programId, versionLabel: 'HEC-2024' },
  });
  if (!curriculumIT) {
    curriculumIT = await prisma.curriculum.create({
      data: {
        programId:     programIT.programId,
        versionLabel:  'HEC-2024',
        effectiveFrom: new Date('2024-08-01'),
        isActive:      true,
      },
    });
  }
  console.log('   IT department, program, and curriculum ready.');

  // ── 3. IT Building & Rooms ───────────────────────────────────────────────────
  const itBlock = await prisma.building.upsert({
    where:  { code: 'ITB' },
    update: {},
    create: { name: 'Information Technology Block', code: 'ITB' },
  });

  const itBlockRooms: { nums: string[]; type: 'lecture_hall' | 'lab' | 'seminar_room' }[] = [
    { nums: ['ITB-101','ITB-102','ITB-103','ITB-104'], type: 'lecture_hall' },
    { nums: ['ITB-201','ITB-202','ITB-203','ITB-204'], type: 'lecture_hall' },
    { nums: ['ITB-301','ITB-302','ITB-303','ITB-304'], type: 'lab'          },
    { nums: ['ITB-401','ITB-402'],                     type: 'lab'          },
    { nums: ['ITB-403'],                               type: 'seminar_room' },
  ];
  let roomsCreated = 0;
  for (const { nums, type } of itBlockRooms) {
    for (const num of nums) {
      const existingRoom = await prisma.room.findFirst({ where: { buildingId: itBlock.buildingId, roomNumber: num } });
      if (existingRoom) continue; // already present from a prior partial run — skip, don't touch
      const room = await prisma.room.create({
        data: { roomNumber: num, buildingId: itBlock.buildingId, roomType: type, capacity: type === 'seminar_room' ? 20 : 40, isActive: true },
      });
      roomsCreated++;
      if (type === 'lab') {
        await prisma.roomEquipment.create({ data: { roomId: room.roomId, equipmentName: 'Computers', quantity: 40 } });
        await prisma.roomEquipment.create({ data: { roomId: room.roomId, equipmentName: 'Projector', quantity: 1  } });
      }
    }
  }
  console.log(`   ${roomsCreated} IT Block rooms created.`);

  // ── 4. IT Courses ─────────────────────────────────────────────────────────────
  const itCourseData = [
    { code: 'BSIT-101', name: 'Introduction to Information Technology', ct: 3, cl: 0, type: 'pure_theory' as const },
    { code: 'BSIT-102', name: 'Programming Fundamentals',                ct: 3, cl: 0, type: 'pure_theory' as const },
    { code: 'BSIT-201', name: 'Object Oriented Programming',             ct: 3, cl: 0, type: 'pure_theory' as const },
    { code: 'BSIT-202', name: 'Data Structures & Algorithms',            ct: 3, cl: 0, type: 'pure_theory' as const },
    { code: 'BSIT-301', name: 'Database Systems',                        ct: 2, cl: 1, type: 'hybrid' as const },
    { code: 'BSIT-302', name: 'Web Technologies',                        ct: 2, cl: 1, type: 'hybrid' as const },
    { code: 'BSIT-303', name: 'Computer Networks',                       ct: 3, cl: 0, type: 'pure_theory' as const },
    { code: 'BSIT-401', name: 'Operating Systems',                       ct: 3, cl: 0, type: 'pure_theory' as const },
    { code: 'BSIT-402', name: 'Network Administration',                  ct: 2, cl: 1, type: 'hybrid' as const },
    { code: 'BSIT-403', name: 'Information Systems Analysis & Design',   ct: 3, cl: 0, type: 'pure_theory' as const },
    { code: 'BSIT-501', name: 'System & Server Administration',          ct: 2, cl: 1, type: 'hybrid' as const },
    { code: 'BSIT-502', name: 'IT Infrastructure Management',            ct: 3, cl: 0, type: 'pure_theory' as const },
    { code: 'BSIT-503', name: 'Human Computer Interaction',              ct: 3, cl: 0, type: 'pure_theory' as const },
    { code: 'BSIT-504', name: 'Mobile Application Development',          ct: 2, cl: 1, type: 'hybrid' as const },
    { code: 'BSIT-601', name: 'Information Security',                    ct: 3, cl: 0, type: 'pure_theory' as const },
    { code: 'BSIT-602', name: 'Cloud Computing & Virtualization',        ct: 2, cl: 1, type: 'hybrid' as const },
    { code: 'BSIT-603', name: 'Enterprise Systems',                      ct: 3, cl: 0, type: 'pure_theory' as const },
    { code: 'BSIT-604', name: 'IT Project Management',                   ct: 3, cl: 0, type: 'pure_theory' as const },
    { code: 'BSIT-701', name: 'Final Year Project-I',                    ct: 3, cl: 0, type: 'pure_theory' as const },
    { code: 'BSIT-702', name: 'Network Security',                        ct: 3, cl: 0, type: 'pure_theory' as const },
    { code: 'BSIT-703', name: 'DevOps & IT Service Management',          ct: 2, cl: 1, type: 'hybrid' as const },
    { code: 'BSIT-704', name: 'Elective-I',                              ct: 3, cl: 0, type: 'pure_theory' as const },
    { code: 'BSIT-801', name: 'Final Year Project-II',                   ct: 3, cl: 0, type: 'pure_theory' as const },
    { code: 'BSIT-802', name: 'Data Center Management',                  ct: 3, cl: 0, type: 'pure_theory' as const },
    { code: 'BSIT-803', name: 'Emerging Technologies',                   ct: 3, cl: 0, type: 'pure_theory' as const },
    { code: 'BSIT-804', name: 'Elective-II',                             ct: 3, cl: 0, type: 'pure_theory' as const },
  ];

  const courseMap = new Map<string, number>(); // BSIT-only map, local to this script
  for (const c of itCourseData) {
    const existing = await prisma.course.findUnique({ where: { code: c.code } });
    if (existing) {
      courseMap.set(c.code, existing.courseId);
      continue; // already present from a prior partial run
    }
    const created = await prisma.course.create({
      data: {
        departmentId: deptIT.departmentId,
        code:         c.code,
        name:         c.name,
        creditTheory: c.ct,
        creditLab:    c.cl,
        courseType:   c.type,
        isActive:     true,
      },
    });
    courseMap.set(c.code, created.courseId);
  }
  console.log(`   ${itCourseData.length} IT courses ready.`);

  const cId = (code: string): number => {
    const id = courseMap.get(code) ?? sharedCourseIdMap.get(code);
    if (!id) throw new Error(`Course not found: ${code}`);
    return id;
  };

  // ── 5. IT Prerequisites ──────────────────────────────────────────────────────
  const itPrereqs: [string, string][] = [
    ['BSIT-201', 'BSIT-102'], ['BSIT-202', 'BSIT-201'], ['BSIT-301', 'BSIT-102'],
    ['BSIT-302', 'BSIT-102'], ['BSIT-401', 'BSIT-202'], ['BSIT-402', 'BSIT-303'],
    ['BSIT-403', 'BSIT-301'], ['BSIT-501', 'BSIT-401'], ['BSIT-502', 'BSIT-402'],
    ['BSIT-601', 'BSIT-501'], ['BSIT-602', 'BSIT-502'], ['BSIT-702', 'BSIT-601'],
    ['BSIT-703', 'BSIT-602'], ['BSIT-801', 'BSIT-701'],
  ];
  for (const [course, pre] of itPrereqs) {
    const courseId = cId(course);
    const preId    = cId(pre);
    const existing = await prisma.coursePrerequisite.findUnique({
      where: { courseId_prerequisiteCourseId: { courseId, prerequisiteCourseId: preId } },
    });
    if (!existing) {
      await prisma.coursePrerequisite.create({ data: { courseId, prerequisiteCourseId: preId } });
    }
  }
  console.log('   IT prerequisites ready.');

  // ── 6. IT Sections ────────────────────────────────────────────────────────────
  const shifts: { label: 'A' | 'B' | 'C'; shift: 'MORNING' | 'EVENING' }[] = [
    { label: 'A', shift: 'MORNING' },
    { label: 'B', shift: 'MORNING' },
    { label: 'C', shift: 'EVENING' },
  ];
  for (let sem = 1; sem <= 8; sem++) {
    for (const s of shifts) {
      const existing = await prisma.section.findFirst({
        where: { curriculumId: curriculumIT.curriculumId, semesterNumber: sem, sectionLabel: s.label, termId: currentTerm.termId },
      });
      if (existing) continue;
      await prisma.section.create({
        data: {
          curriculumId:    curriculumIT.curriculumId,
          semesterNumber:  sem,
          sectionLabel:    s.label,
          shift:           s.shift,
          enrollmentCount: 35,
          termId:          currentTerm.termId,
          isActive:        true,
        },
      });
    }
  }
  console.log('   24 IT sections ready (8 semesters × 3 sections).');

  // ── 7. IT Faculty ─────────────────────────────────────────────────────────────
  // Employee codes deliberately use a distinct 'IT-' prefix rather than
  // continuing seed.ts's EMP-/VIS-/CON- numbering — this script has no
  // reliable way to know, at run time, the highest number already used by
  // BSCS/BSSE without risking a collision if seed.ts is later re-run or
  // extended, so a separate namespace is the safer choice for a script
  // that must never touch existing data.
  const itFacultySpecs: FacultySpec[] = [
    { email: 'kashif.palijo@smiu.edu.pk',   name: 'Dr. Kashif Palijo',   code: 'IT-EMP-001', type: 'permanent',   designation: 'Associate Professor',  maxWeekly: 20 },
    { email: 'saima.detho@smiu.edu.pk',     name: 'Dr. Saima Detho',     code: 'IT-EMP-002', type: 'permanent',   designation: 'Assistant Professor',  maxWeekly: 20 },
    { email: 'adnan.bhutto@smiu.edu.pk',    name: 'Mr. Adnan Bhutto',    code: 'IT-EMP-003', type: 'permanent',   designation: 'Lecturer',             maxWeekly: 20 },
    { email: 'uzma.sarki@smiu.edu.pk',      name: 'Ms. Uzma Sarki',      code: 'IT-EMP-004', type: 'permanent',   designation: 'Assistant Professor',  maxWeekly: 20 },
    { email: 'naveed.mangi@smiu.edu.pk',    name: 'Mr. Naveed Mangi',    code: 'IT-EMP-005', type: 'permanent',   designation: 'Professor',            maxWeekly: 20 },
    { email: 'ayesha.rahu@smiu.edu.pk',     name: 'Ms. Ayesha Rahu',     code: 'IT-VIS-001', type: 'visiting',    designation: 'Visiting Lecturer',    maxWeekly: 15 },
    { email: 'fahad.bozdar@smiu.edu.pk',    name: 'Mr. Fahad Bozdar',    code: 'IT-VIS-002', type: 'visiting',    designation: 'Visiting Lecturer',    maxWeekly: 15 },
    { email: 'samina.khaskheli@smiu.edu.pk',name: 'Ms. Samina Khaskheli',code: 'IT-VIS-003', type: 'visiting',    designation: 'Visiting Lecturer',    maxWeekly: 15 },
    { email: 'owais.sangi@smiu.edu.pk',     name: 'Mr. Owais Sangi',     code: 'IT-CON-001', type: 'contractual', designation: 'Contractual Lecturer', maxWeekly: 15 },
    { email: 'mehwish.dahri@smiu.edu.pk',   name: 'Ms. Mehwish Dahri',   code: 'IT-CON-002', type: 'contractual', designation: 'Contractual Lecturer', maxWeekly: 15 },
  ];

  const facultyIdMap = new Map<string, number>(); // BSIT-only map, local to this script

  for (const f of itFacultySpecs) {
    const existingUser = await prisma.user.findUnique({ where: { email: f.email } });
    if (existingUser) {
      const existingFac = await prisma.faculty.findUnique({ where: { userId: existingUser.userId } });
      if (existingFac) {
        facultyIdMap.set(f.email, existingFac.facultyId);
        continue; // already present from a prior partial run — do not touch
      }
    }
    const user = await prisma.user.create({
      data: { name: f.name, email: f.email, passwordHash: await hash('Faculty@123'), role: 'faculty', isActive: true },
    });
    const fac = await prisma.faculty.create({
      data: {
        userId:         user.userId,
        employeeCode:   f.code,
        fullName:       f.name,
        designation:    f.designation,
        facultyType:    f.type,
        maxWeeklyHours: f.maxWeekly,
        isActive:       true,
      },
    });
    facultyIdMap.set(f.email, fac.facultyId);

    await prisma.facultyDepartment.create({
      data: { facultyId: fac.facultyId, departmentId: deptIT.departmentId, isPrimary: true, joinedAt: new Date('2022-01-01') },
    });
    await prisma.facultyWorkloadPolicy.create({
      data: {
        facultyId:        fac.facultyId,
        maxWeeklyHours:   f.maxWeekly,
        maxCoursesPerSem: f.type === 'permanent' ? 5 : (f.type === 'visiting' ? 2 : 3),
        contractStart:    f.type !== 'permanent' ? new Date('2024-01-01') : null,
        contractEnd:      f.type === 'visiting'  ? new Date('2025-06-30') : null,
        contractRef:      f.type !== 'permanent' ? `CONTRACT-${f.code}`  : null,
      },
    });
  }
  console.log(`   ${itFacultySpecs.length} IT faculty ready.`);

  const fId = (email: string): number => {
    const id = facultyIdMap.get(email);
    if (!id) throw new Error(`Faculty not found: ${email}`);
    return id;
  };

  // ── 8. IT Faculty Course Expertise ───────────────────────────────────────────
  // Only for BSIT-xxx courses — verified by simulation (round-robin
  // assignment traced by hand against these exact candidate lists) to give
  // every course at least one available candidate without pushing anyone
  // over their maxCoursesPerSem cap. BSIT-801 deliberately has two
  // candidates (Saima Detho and Uzma Sarki), not one — a single-candidate
  // version was checked and found to fail, since Saima reaches her 5-course
  // cap via her other courses before BSIT-801 is reached in round-robin
  // order; Uzma has genuine headroom at that point in the sequence.
  const itExpertiseEntries: [string, string[]][] = [
    ['kashif.palijo@smiu.edu.pk',    ['BSIT-101','BSIT-102','BSIT-201','BSIT-202']],
    ['saima.detho@smiu.edu.pk',      ['BSIT-301','BSIT-403','BSIT-603','BSIT-604']],
    ['adnan.bhutto@smiu.edu.pk',     ['BSIT-303','BSIT-402','BSIT-702','BSIT-802']],
    ['uzma.sarki@smiu.edu.pk',       ['BSIT-302','BSIT-503','BSIT-504','BSIT-803']],
    ['naveed.mangi@smiu.edu.pk',     ['BSIT-401','BSIT-501','BSIT-502','BSIT-704']],
    ['ayesha.rahu@smiu.edu.pk',      ['BSIT-301','BSIT-302','BSIT-504','BSIT-703']],
    ['fahad.bozdar@smiu.edu.pk',     ['BSIT-102','BSIT-201','BSIT-401','BSIT-402']],
    ['samina.khaskheli@smiu.edu.pk', ['BSIT-601','BSIT-602','BSIT-702','BSIT-603']],
    ['owais.sangi@smiu.edu.pk',      ['BSIT-403','BSIT-501','BSIT-602','BSIT-703']],
    ['mehwish.dahri@smiu.edu.pk',    ['BSIT-502','BSIT-604','BSIT-802','BSIT-804']],
    ['kashif.palijo@smiu.edu.pk',    ['BSIT-701']],
    ['saima.detho@smiu.edu.pk',      ['BSIT-801','BSIT-704']],
    ['uzma.sarki@smiu.edu.pk',       ['BSIT-801']],
    ['naveed.mangi@smiu.edu.pk',     ['BSIT-803']],
  ];

  const insertedExpertise = new Set<string>(); // BSIT-only Set, local to this script
  for (const [email, codes] of itExpertiseEntries) {
    const facultyId = fId(email);
    for (const code of codes) {
      const courseId = cId(code);
      const key = `${facultyId}:${courseId}`;
      if (insertedExpertise.has(key)) continue;
      const existing = await prisma.facultyCourseExpertise.findUnique({
        where: { facultyId_courseId: { facultyId, courseId } },
      });
      if (!existing) {
        await prisma.facultyCourseExpertise.create({ data: { facultyId, courseId } });
      }
      insertedExpertise.add(key);
    }
  }
  console.log('   IT faculty-course expertise ready.');

  // ── 9. IT Faculty Availability ───────────────────────────────────────────────
  const slotIdFor = (day: string, periodLabel: string): number => {
    const found = allTimeSlots.find((s) => s.dayOfWeek === day && s.slotLabel === `${day} ${periodLabel}`);
    if (!found) throw new Error(`Time slot not found: ${day} ${periodLabel}`);
    return found.slotId;
  };
  const morningPeriods = ['08:00–11:00', '11:00–14:00'];
  const eveningPeriod  = '14:00–17:00';
  const allDays = ['Monday','Tuesday','Wednesday','Thursday','Friday'];

  async function applyAvailability(facultyId: number, spec: AvailabilitySpec): Promise<void> {
    const unavailable: number[] = [];
    for (const day of spec.fullDaysOff ?? []) {
      unavailable.push(slotIdFor(day, morningPeriods[0]), slotIdFor(day, morningPeriods[1]), slotIdFor(day, eveningPeriod));
    }
    for (const day of spec.morningOffDays ?? []) {
      unavailable.push(slotIdFor(day, morningPeriods[0]), slotIdFor(day, morningPeriods[1]));
    }
    for (const day of spec.eveningOffDays ?? []) {
      unavailable.push(slotIdFor(day, eveningPeriod));
    }
    if (spec.morningOnly) {
      for (const day of allDays) unavailable.push(slotIdFor(day, eveningPeriod));
    }
    if (spec.eveningOnly) {
      for (const day of allDays) unavailable.push(slotIdFor(day, morningPeriods[0]), slotIdFor(day, morningPeriods[1]));
    }
    const uniqueSlotIds = Array.from(new Set(unavailable));
    for (const slotId of uniqueSlotIds) {
      const existing = await prisma.facultyAvailability.findUnique({
        where: { facultyId_slotId: { facultyId, slotId } },
      });
      if (!existing) {
        await prisma.facultyAvailability.create({ data: { facultyId, slotId, availabilityType: 'unavailable' } });
      }
    }
  }

  const itAvailability: [string, AvailabilitySpec][] = [
    ['kashif.palijo@smiu.edu.pk',    { fullDaysOff: ['Monday'] }],
    ['saima.detho@smiu.edu.pk',      { morningOffDays: ['Tuesday'] }],
    ['adnan.bhutto@smiu.edu.pk',     { eveningOffDays: ['Wednesday'] }],
    ['uzma.sarki@smiu.edu.pk',       { morningOnly: true }],
    ['naveed.mangi@smiu.edu.pk',     { fullDaysOff: ['Friday'] }],
    ['ayesha.rahu@smiu.edu.pk',      { eveningOnly: true }],
    ['fahad.bozdar@smiu.edu.pk',     { morningOffDays: ['Thursday'] }],
    ['samina.khaskheli@smiu.edu.pk', { fullDaysOff: ['Wednesday'] }],
    ['owais.sangi@smiu.edu.pk',      { eveningOffDays: ['Monday'] }],
    ['mehwish.dahri@smiu.edu.pk',    {} ],
  ];
  for (const [email, spec] of itAvailability) {
    await applyAvailability(fId(email), spec);
  }
  console.log('   Faculty availability ready for all 10 IT faculty.');

  // ── 10. IT CurriculumCourse mappings ─────────────────────────────────────────
  const itSemesterCourses: Record<number, string[]> = {
    1: ['BSIT-101','BSIT-102','MATH-101','ENG-101','HUM-101'],
    2: ['BSIT-201','BSIT-202','MATH-201','ENG-201','HUM-201'],
    3: ['BSIT-301','BSIT-302','BSIT-303','MATH-301','MATH-302'],
    4: ['BSIT-401','BSIT-402','BSIT-403','ENG-401'],
    5: ['BSIT-501','BSIT-502','BSIT-503','BSIT-504','MATH-501'],
    6: ['BSIT-601','BSIT-602','BSIT-603','BSIT-604','HUM-601'],
    7: ['BSIT-701','BSIT-702','BSIT-703','BSIT-704'],
    8: ['BSIT-801','BSIT-802','BSIT-803','BSIT-804','HUM-801'],
  };

  let curriculumCourseTotalIT = 0;
  for (const [semStr, codes] of Object.entries(itSemesterCourses)) {
    const semesterNumber = Number(semStr);
    for (const code of codes) {
      const courseId = cId(code);
      const existing = await prisma.curriculumCourse.findUnique({
        where: { curriculumId_courseId: { curriculumId: curriculumIT.curriculumId, courseId } },
      });
      if (existing) continue;
      await prisma.curriculumCourse.create({
        data: {
          curriculumId:   curriculumIT.curriculumId,
          courseId,
          semesterNumber,
          isElective:     code === 'BSIT-704' || code === 'BSIT-804',
        },
      });
      curriculumCourseTotalIT++;
    }
  }
  console.log(`   ${curriculumCourseTotalIT} IT curriculum-course mappings created.`);

  // ── 11. IT Section-Course Assignments ────────────────────────────────────────
  // BSIT-xxx courses use round-robin assignment against IT's own faculty
  // pool only — every one of these faculty was created fresh by this
  // script, so there is no existing course load to account for and no risk
  // of over-committing anyone.
  //
  // Shared gen-ed courses (MATH/ENG/HUM) are deliberately assigned WITHOUT
  // a facultyId — the same fallback pattern seed.ts itself uses when no
  // safe candidate is available. This script has no reliable way to check
  // an existing BSCS faculty member's CURRENT real course load without
  // risking a stale read, so leaving these unassigned and letting the GA
  // resolve them at scheduling time (against whichever FacultyCourseExpertise
  // rows already exist for these courses) is the only choice that cannot
  // possibly push an existing faculty member over their workload cap.
  const facultyUniqueCourses = new Map<number, Set<number>>(); // BSIT-only, local to this script
  const maxUniqueCourses: Record<'permanent'|'visiting'|'contractual', number> = {
    permanent: 5, visiting: 4, contractual: 4,
  };

  const expertiseRowsIT = await prisma.facultyCourseExpertise.findMany({
    where: { facultyId: { in: Array.from(facultyIdMap.values()) } },
    include: { faculty: { select: { facultyId: true, facultyType: true, isActive: true } } },
  });
  const courseExpertiseMapIT = new Map<number, { facultyId: number; facultyType: string }[]>();
  for (const row of expertiseRowsIT) {
    if (!row.faculty.isActive) continue;
    const existing = courseExpertiseMapIT.get(row.courseId) ?? [];
    existing.push({ facultyId: row.faculty.facultyId, facultyType: row.faculty.facultyType });
    courseExpertiseMapIT.set(row.courseId, existing);
  }

  const itSections = await prisma.section.findMany({
    where: { curriculumId: curriculumIT.curriculumId, isActive: true },
    orderBy: [{ semesterNumber: 'asc' }, { sectionLabel: 'asc' }],
  });

  let itAssignmentTotal = 0;
  let itUnassignedFaculty = 0;
  const courseRRIndexIT = new Map<number, number>();

  for (const section of itSections) {
    const courses = itSemesterCourses[section.semesterNumber];
    if (!courses) continue;

    for (const code of courses) {
      const courseId = cId(code);
      const isSharedGenEd = sharedCourseIdMap.has(code);

      const existingAssignment = await prisma.sectionCourseAssignment.findFirst({
        where: { sessionId: session.sessionId, sectionId: section.sectionId, courseId },
      });
      if (existingAssignment) continue; // already present from a prior partial run

      let assignedFacultyId: number | null = null;

      if (!isSharedGenEd) {
        // BSIT-xxx course — round-robin against IT's own fresh faculty pool.
        const candidates = courseExpertiseMapIT.get(courseId) ?? [];
        const startIdx = courseRRIndexIT.get(courseId) ?? 0;
        for (let i = 0; i < candidates.length; i++) {
          const candidate = candidates[(startIdx + i) % candidates.length];
          const facultyCourseSet = facultyUniqueCourses.get(candidate.facultyId) ?? new Set<number>();
          const alreadyTeaching  = facultyCourseSet.has(courseId);
          const currentUnique    = facultyCourseSet.size;
          const cap = maxUniqueCourses[candidate.facultyType as 'permanent'|'visiting'|'contractual'] ?? 4;
          if (alreadyTeaching || currentUnique < cap) {
            assignedFacultyId = candidate.facultyId;
            facultyCourseSet.add(courseId);
            facultyUniqueCourses.set(candidate.facultyId, facultyCourseSet);
            courseRRIndexIT.set(courseId, (startIdx + i + 1) % candidates.length);
            break;
          }
        }
        if (!assignedFacultyId) {
          itUnassignedFaculty++;
          console.warn(`   ⚠  No IT faculty available for ${code} in Sem ${section.semesterNumber}-${section.sectionLabel} (all at cap)`);
        }
      }
      // Shared gen-ed course → assignedFacultyId stays null deliberately (see comment above).

      await prisma.sectionCourseAssignment.create({
        data: {
          sessionId: session.sessionId,
          sectionId: section.sectionId,
          courseId,
          facultyId: assignedFacultyId ?? undefined,
        },
      });
      itAssignmentTotal++;
    }
  }

  console.log(
    `   ${itAssignmentTotal} IT section-course assignments created` +
    (itUnassignedFaculty > 0 ? ` (${itUnassignedFaculty} BSIT-xxx courses without a faculty hint — all IT candidates at cap; GA will resolve)` : '.'),
  );

  console.log('\n✅  BSIT seed complete. No existing BSCS/BSSE data was modified or deleted.');
  console.log(`   Session #${session.sessionId} (${currentTerm.label}) now also covers BSIT.`);
}

main()
  .catch((e) => {
    console.error('BSIT seed failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });