/**
 * prisma/seed-bsit.ts
 *
 * Standalone, additive-only demo seed for BS Information Technology (BSIT).
 * Run AFTER prisma/seed.ts, against the same already-seeded BSCS/BSSE
 * database. Does NOT modify or depend on seed.ts running again — it reads
 * what seed.ts already created (shared MATH/ENG/HUM courses, the current
 * scheduling session) and adds a complete third-program dataset alongside it.
 *
 * Architecture mirrors seed.ts's BSSE block exactly: own Department/
 * Program/Curriculum, own Building+Rooms, own Courses (BSIT-specific +
 * reuse of shared MATH/ENG/HUM course rows), own Prerequisites, own
 * Sections (8 semesters x 3 = 24), own Faculty (continuing the EMP-/VIS-/
 * CON- numbering from wherever seed.ts left off), own FacultyCourseExpertise,
 * own FacultyWorkloadPolicy, own availability, then CurriculumCourse
 * mappings and SectionCourseAssignment via the same round-robin logic
 * seed.ts uses for BSCS/BSSE.
 *
 * CRITICAL DESIGN DECISION (confirmed by the task's own requirement #10):
 * BSIT reuses the existing shared MATH-101/MATH-201/MATH-301/MATH-302/
 * MATH-501/ENG-101/ENG-201/ENG-401/HUM-101/HUM-201/HUM-601/HUM-801 course
 * rows (same courseId as BSCS/BSSE) rather than duplicating them - but
 * BSIT's OWN new faculty get expertise in those same shared courseIds,
 * and the round-robin candidate pool for BSIT's assignments is filtered to
 * ONLY BSIT's own newly-created faculty (see bsitFacultyIds below). This
 * guarantees BSIT's additional demand on those shared courses is absorbed
 * by BSIT's own new capacity, never by drawing on the existing BSCS/BSSE
 * Math/English/Humanities faculty, who are already near their own capacity
 * limit (this was the exact bottleneck root-caused and fixed earlier this
 * project - reusing shared courses without adding matching capacity would
 * silently reintroduce it).
 *
 * Run with:
 *   npx tsx prisma/seed-bsit.ts
 */

import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function hash(plain: string): Promise<string> {
  return bcrypt.hash(plain, 12);
}

async function main() {
  console.log('🔧  Seeding BSIT (BS Information Technology) demo data…\n');

  // ── Guard: additive-only, safe to re-run, never touches BSCS/BSSE ──────────
  // Checks the Department (the FIRST entity this script creates), not the
  // Program - a run that fails partway through (as happened here: got past
  // Department/Program/Curriculum/Rooms/Courses/Sections/Faculty, then hit
  // a duplicate-key error on FacultyCourseExpertise) leaves the Department
  // row committed regardless of the later failure, since each create() is
  // an independent, immediately-committed call, not wrapped in a single
  // transaction. Checking the true first-created entity means this guard
  // reliably detects ANY partial prior run, not just a fully-completed one.
  const existingDept = await prisma.department.findFirst({ where: { code: 'IT' } });
  if (existingDept) {
    console.log('   A "IT" department already exists — this looks like a partial or');
    console.log('   completed prior BSIT seed run. Run prisma/remove-bsit.ts first to');
    console.log('   clean up, then re-run this script. Exiting without changes.');
    return;
  }

  // ── Read what seed.ts already created ───────────────────────────────────────
  const currentTerm = await prisma.academicTerm.findFirst({ where: { isCurrent: true } });
  if (!currentTerm) throw new Error('No current AcademicTerm found — run prisma/seed.ts first.');

  const session = await prisma.schedulingSession.findFirst({
    where: { termId: currentTerm.termId },
    orderBy: { createdAt: 'desc' },
  });
  if (!session) throw new Error('No SchedulingSession found for the current term — run prisma/seed.ts first.');

  const sharedCourseCodes = [
    'MATH-101', 'MATH-201', 'MATH-301', 'MATH-302', 'MATH-501',
    'ENG-101', 'ENG-201', 'ENG-401',
    'HUM-101', 'HUM-201', 'HUM-601', 'HUM-801',
  ];
  const sharedCourses = await prisma.course.findMany({ where: { code: { in: sharedCourseCodes } } });
  if (sharedCourses.length !== sharedCourseCodes.length) {
    throw new Error(
      `Expected ${sharedCourseCodes.length} shared courses from seed.ts, found ${sharedCourses.length} — ` +
      'run prisma/seed.ts first.',
    );
  }
  const sharedCourseMap = new Map(sharedCourses.map((c) => [c.code, c]));

  // ── 1. Department, Program, Curriculum ──────────────────────────────────────
  const deptIT = await prisma.department.create({
    data: { name: 'Information Technology', code: 'IT' },
  });
  const programIT = await prisma.program.create({
    data: { departmentId: deptIT.departmentId, code: 'BSIT', name: 'BS Information Technology', totalSemesters: 8 },
  });
  const curriculumIT = await prisma.curriculum.create({
    data: { programId: programIT.programId, versionLabel: '2024', isActive: true },
  });
  console.log('   IT department, BSIT program, and curriculum created.');

  // ── 2. Building & Rooms ──────────────────────────────────────────────────────
  const itBlock = await prisma.building.create({ data: { name: 'Information Technology Block', code: 'ITB' } });
  const itRooms: { nums: string[]; type: 'lecture_hall' | 'lab' | 'seminar_room' }[] = [
    { nums: ['ITB-101', 'ITB-102', 'ITB-103', 'ITB-104'], type: 'lecture_hall' },
    { nums: ['ITB-201', 'ITB-202', 'ITB-203'],            type: 'lecture_hall' },
    { nums: ['ITB-301', 'ITB-302', 'ITB-303', 'ITB-304'], type: 'lab'          },
    { nums: ['ITB-401', 'ITB-402', 'ITB-403'],            type: 'lab'          },
    { nums: ['ITB-404'],                                  type: 'seminar_room' },
  ];
  for (const { nums, type } of itRooms) {
    for (const num of nums) {
      const room = await prisma.room.create({
        data: { roomNumber: num, buildingId: itBlock.buildingId, roomType: type, capacity: type === 'seminar_room' ? 20 : 40, isActive: true },
      });
      if (type === 'lab') {
        await prisma.roomEquipment.create({ data: { roomId: room.roomId, equipmentName: 'Computers', quantity: 40 } });
        await prisma.roomEquipment.create({ data: { roomId: room.roomId, equipmentName: 'Projector', quantity: 1  } });
      }
    }
  }
  const itRoomCount = itRooms.reduce((n, r) => n + r.nums.length, 0);
  console.log(`   ${itRoomCount} IT Block rooms created (${itRoomCount - 3} lecture/lab, 3 dedicated lab, 1 seminar).`);

  // ── 3. BSIT Courses ──────────────────────────────────────────────────────────
  // 26 IT-xxx courses, 8 hybrid (theory+lab) + 18 pure_theory, plus reuse of
  // the 12 shared MATH/ENG/HUM courses already created by seed.ts.
  type CourseSpec = { code: string; name: string; type: 'pure_theory' | 'hybrid'; theory: number; lab: number };
  const itCourseSpecs: CourseSpec[] = [
    { code: 'IT-101', name: 'Introduction to Information Technology',       type: 'pure_theory', theory: 3, lab: 0 },
    { code: 'IT-102', name: 'IT Fundamentals Lab',                          type: 'hybrid',       theory: 2, lab: 1 },
    { code: 'IT-201', name: 'Data Communication and Networking',            type: 'pure_theory', theory: 3, lab: 0 },
    { code: 'IT-202', name: 'Web Technologies',                             type: 'hybrid',       theory: 2, lab: 1 },
    { code: 'IT-301', name: 'Operating Systems for IT',                     type: 'pure_theory', theory: 3, lab: 0 },
    { code: 'IT-302', name: 'Object-Oriented Programming for IT',           type: 'pure_theory', theory: 3, lab: 0 },
    { code: 'IT-303', name: 'Network Administration Lab',                   type: 'hybrid',       theory: 2, lab: 1 },
    { code: 'IT-401', name: 'Database Systems',                             type: 'pure_theory', theory: 3, lab: 0 },
    { code: 'IT-402', name: 'Database Administration Lab',                  type: 'hybrid',       theory: 2, lab: 1 },
    { code: 'IT-403', name: 'IT Infrastructure Design',                     type: 'pure_theory', theory: 3, lab: 0 },
    { code: 'IT-404', name: 'Human-Computer Interaction',                   type: 'pure_theory', theory: 3, lab: 0 },
    { code: 'IT-501', name: 'Information Security Fundamentals',            type: 'pure_theory', theory: 3, lab: 0 },
    { code: 'IT-502', name: 'Server Administration',                        type: 'pure_theory', theory: 3, lab: 0 },
    { code: 'IT-503', name: 'IT Service Management',                        type: 'pure_theory', theory: 3, lab: 0 },
    { code: 'IT-504', name: 'Systems Administration Lab',                   type: 'hybrid',       theory: 2, lab: 1 },
    { code: 'IT-601', name: 'Cloud Computing Fundamentals',                 type: 'pure_theory', theory: 3, lab: 0 },
    { code: 'IT-602', name: 'Information Security Lab',                     type: 'hybrid',       theory: 2, lab: 1 },
    { code: 'IT-603', name: 'Enterprise Systems',                           type: 'pure_theory', theory: 3, lab: 0 },
    { code: 'IT-604', name: 'IT Project Management',                        type: 'pure_theory', theory: 3, lab: 0 },
    { code: 'IT-701', name: 'Mobile Application Development',               type: 'pure_theory', theory: 3, lab: 0 },
    { code: 'IT-702', name: 'IT Governance and Compliance',                 type: 'pure_theory', theory: 3, lab: 0 },
    { code: 'IT-703', name: 'Cloud Infrastructure Lab',                     type: 'hybrid',       theory: 2, lab: 1 },
    { code: 'IT-704', name: 'Emerging Technologies in IT',                  type: 'pure_theory', theory: 3, lab: 0 },
    { code: 'IT-705', name: 'IT Elective I',                                type: 'pure_theory', theory: 3, lab: 0 },
    { code: 'IT-801', name: 'Final Year Project I',                        type: 'pure_theory', theory: 3, lab: 0 },
    { code: 'IT-802', name: 'Final Year Project II',                       type: 'pure_theory', theory: 3, lab: 0 },
    { code: 'IT-803', name: 'IT Capstone Systems Integration Lab',          type: 'hybrid',       theory: 2, lab: 1 },
    { code: 'IT-804', name: 'IT Elective II',                               type: 'pure_theory', theory: 3, lab: 0 },
  ];
  const courseMap = new Map(sharedCourses.map((c) => [c.code, c.courseId]));
  for (const spec of itCourseSpecs) {
    const course = await prisma.course.create({
      data: {
        departmentId: deptIT.departmentId,
        code:         spec.code,
        name:         spec.name,
        creditTheory: spec.theory,
        creditLab:    spec.lab,
        courseType:   spec.type,
        maxStudentsPerSession: 40,
        isActive:     true,
      },
    });
    courseMap.set(spec.code, course.courseId);
  }
  console.log(`   ${itCourseSpecs.length} BSIT-specific courses created (8 hybrid, 20 pure_theory), plus ${sharedCourses.length} shared courses reused.`);

  // ── 4. Prerequisites (linear within specialization tracks) ─────────────────
  const itPrereqPairs: [string, string][] = [
    ['IT-201', 'IT-101'], ['IT-301', 'IT-201'], ['IT-401', 'IT-301'],
    ['IT-402', 'IT-401'], ['IT-501', 'IT-401'], ['IT-601', 'IT-501'],
    ['IT-602', 'IT-501'], ['IT-701', 'IT-401'], ['IT-801', 'IT-701'],
    ['IT-802', 'IT-801'],
  ];
  let itPrereqCount = 0;
  for (const [courseCode, prereqCode] of itPrereqPairs) {
    const courseId = courseMap.get(courseCode);
    const prereqId = courseMap.get(prereqCode);
    if (!courseId || !prereqId) continue;
    await prisma.coursePrerequisite.create({ data: { courseId, prerequisiteCourseId: prereqId } });
    itPrereqCount++;
  }
  console.log(`   ${itPrereqCount} BSIT prerequisites created.`);

  // ── 5. Sections (8 semesters x 3 sections = 24) ─────────────────────────────
  const shifts: { label: 'A' | 'B' | 'C'; shift: 'MORNING' | 'EVENING' }[] = [
    { label: 'A', shift: 'MORNING' }, { label: 'B', shift: 'MORNING' }, { label: 'C', shift: 'EVENING' },
  ];
  for (let sem = 1; sem <= 8; sem++) {
    for (const s of shifts) {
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
  console.log('   24 BSIT sections created (8 semesters x 3 sections), tagged to the current term.');

  // ── 6. Faculty ────────────────────────────────────────────────────────────────
  // Continues EMP-/VIS-/CON- numbering from wherever seed.ts left off.
  // Sized from an actual capacity calculation (see the feasibility report at
  // the end of this file's execution), not a guess: 6 permanent + 10 visiting
  // + 10 contractual = 26 new faculty, 420h/week total capacity against a
  // calculated ~360h/week demand (~8% buffer).
  const lastEmp = await prisma.faculty.findFirst({ where: { employeeCode: { startsWith: 'EMP-' } }, orderBy: { employeeCode: 'desc' } });
  const lastVis = await prisma.faculty.findFirst({ where: { employeeCode: { startsWith: 'VIS-' } }, orderBy: { employeeCode: 'desc' } });
  const lastCon = await prisma.faculty.findFirst({ where: { employeeCode: { startsWith: 'CON-' } }, orderBy: { employeeCode: 'desc' } });
  const nextEmp = lastEmp ? parseInt(lastEmp.employeeCode.split('-')[1], 10) + 1 : 1;
  const nextVis = lastVis ? parseInt(lastVis.employeeCode.split('-')[1], 10) + 1 : 1;
  const nextCon = lastCon ? parseInt(lastCon.employeeCode.split('-')[1], 10) + 1 : 1;
  const pad = (n: number) => String(n).padStart(3, '0');

  type FacultySpec = { email: string; name: string; code: string; type: 'permanent' | 'visiting' | 'contractual'; designation: string; maxWeekly: number };
  const itFacultySpecs: FacultySpec[] = [
    // Permanent (6) — core IT specializations
    { email: 'asif.mahar@smiu.edu.pk',      name: 'Dr. Asif Mahar',      code: `EMP-${pad(nextEmp)}`,     type: 'permanent', designation: 'Associate Professor', maxWeekly: 20 },
    { email: 'shazia.dahri@smiu.edu.pk',    name: 'Dr. Shazia Dahri',    code: `EMP-${pad(nextEmp+1)}`,   type: 'permanent', designation: 'Assistant Professor', maxWeekly: 20 },
    { email: 'imtiaz.rajput@smiu.edu.pk',   name: 'Mr. Imtiaz Rajput',   code: `EMP-${pad(nextEmp+2)}`,   type: 'permanent', designation: 'Lecturer',            maxWeekly: 20 },
    { email: 'sania.jokhio@smiu.edu.pk',    name: 'Ms. Sania Jokhio',    code: `EMP-${pad(nextEmp+3)}`,   type: 'permanent', designation: 'Assistant Professor', maxWeekly: 20 },
    { email: 'waseem.buriro@smiu.edu.pk',   name: 'Dr. Waseem Buriro',   code: `EMP-${pad(nextEmp+4)}`,   type: 'permanent', designation: 'Associate Professor', maxWeekly: 20 },
    { email: 'nazia.sheikh@smiu.edu.pk',    name: 'Ms. Nazia Sheikh',    code: `EMP-${pad(nextEmp+5)}`,   type: 'permanent', designation: 'Lecturer',            maxWeekly: 20 },
    // Visiting (10)
    { email: 'fahad.rind@smiu.edu.pk',      name: 'Mr. Fahad Rind',      code: `VIS-${pad(nextVis)}`,     type: 'visiting', designation: 'Visiting Lecturer', maxWeekly: 15 },
    { email: 'hina.chandio@smiu.edu.pk',    name: 'Ms. Hina Chandio',    code: `VIS-${pad(nextVis+1)}`,   type: 'visiting', designation: 'Visiting Lecturer', maxWeekly: 15 },
    { email: 'junaid.samo@smiu.edu.pk',     name: 'Mr. Junaid Samo',     code: `VIS-${pad(nextVis+2)}`,   type: 'visiting', designation: 'Visiting Lecturer', maxWeekly: 15 },
    { email: 'ayesha.leghari@smiu.edu.pk',  name: 'Ms. Ayesha Leghari',  code: `VIS-${pad(nextVis+3)}`,   type: 'visiting', designation: 'Visiting Lecturer', maxWeekly: 15 },
    { email: 'sohail.abro@smiu.edu.pk',     name: 'Mr. Sohail Abro',     code: `VIS-${pad(nextVis+4)}`,   type: 'visiting', designation: 'Visiting Lecturer', maxWeekly: 15 },
    { email: 'mahnoor.talpur@smiu.edu.pk',  name: 'Ms. Mahnoor Talpur',  code: `VIS-${pad(nextVis+5)}`,   type: 'visiting', designation: 'Visiting Lecturer', maxWeekly: 15 },
    { email: 'kashan.magsi@smiu.edu.pk',    name: 'Mr. Kashan Magsi',    code: `VIS-${pad(nextVis+6)}`,   type: 'visiting', designation: 'Visiting Lecturer', maxWeekly: 15 },
    { email: 'rabia.khoso@smiu.edu.pk',     name: 'Ms. Rabia Khoso',     code: `VIS-${pad(nextVis+7)}`,   type: 'visiting', designation: 'Visiting Lecturer', maxWeekly: 15 },
    { email: 'zubair.solangi@smiu.edu.pk',  name: 'Mr. Zubair Solangi',  code: `VIS-${pad(nextVis+8)}`,   type: 'visiting', designation: 'Visiting Lecturer', maxWeekly: 15 },
    { email: 'iqra.brohi@smiu.edu.pk',      name: 'Ms. Iqra Brohi',      code: `VIS-${pad(nextVis+9)}`,   type: 'visiting', designation: 'Visiting Lecturer', maxWeekly: 15 },
    // Contractual (8)
    { email: 'adeel.panhwar@smiu.edu.pk',   name: 'Mr. Adeel Panhwar',   code: `CON-${pad(nextCon)}`,     type: 'contractual', designation: 'Contractual Lecturer', maxWeekly: 15 },
    { email: 'sadaf.junejo@smiu.edu.pk',    name: 'Ms. Sadaf Junejo',    code: `CON-${pad(nextCon+1)}`,   type: 'contractual', designation: 'Contractual Lecturer', maxWeekly: 15 },
    { email: 'noman.chandio@smiu.edu.pk',   name: 'Mr. Noman Chandio',   code: `CON-${pad(nextCon+2)}`,   type: 'contractual', designation: 'Contractual Lecturer', maxWeekly: 15 },
    { email: 'zainab.memon@smiu.edu.pk',    name: 'Ms. Zainab Memon',    code: `CON-${pad(nextCon+3)}`,   type: 'contractual', designation: 'Contractual Lecturer', maxWeekly: 15 },
    { email: 'hassan.rajar@smiu.edu.pk',    name: 'Mr. Hassan Rajar',    code: `CON-${pad(nextCon+4)}`,   type: 'contractual', designation: 'Contractual Lecturer', maxWeekly: 15 },
    { email: 'komal.abbasi@smiu.edu.pk',    name: 'Ms. Komal Abbasi',    code: `CON-${pad(nextCon+5)}`,   type: 'contractual', designation: 'Contractual Lecturer', maxWeekly: 15 },
    { email: 'bilal.mahesar@smiu.edu.pk',   name: 'Mr. Bilal Mahesar',   code: `CON-${pad(nextCon+6)}`,   type: 'contractual', designation: 'Contractual Lecturer', maxWeekly: 15 },
    { email: 'sundas.laghari@smiu.edu.pk',  name: 'Ms. Sundas Laghari',  code: `CON-${pad(nextCon+7)}`,   type: 'contractual', designation: 'Contractual Lecturer', maxWeekly: 15 },
    { email: 'yasir.khaskheli@smiu.edu.pk', name: 'Mr. Yasir Khaskheli', code: `CON-${pad(nextCon+8)}`,   type: 'contractual', designation: 'Contractual Lecturer', maxWeekly: 15 },
    { email: 'faryal.nizamani@smiu.edu.pk', name: 'Ms. Faryal Nizamani', code: `CON-${pad(nextCon+9)}`,   type: 'contractual', designation: 'Contractual Lecturer', maxWeekly: 15 },
    // Dedicated shared-course backup (13) — added after live GA execution
    // showed FACULTY_WORKLOAD_EXCEEDED violations traced to permanent
    // faculty each holding two 18h-demand shared courses simultaneously.
    // Each of these is dedicated to exactly ONE shared course, no other
    // teaching load at all, so their hours stay predictably low regardless
    // of how the round-robin/GA distributes sections.
    { email: 'saleem.jamali@smiu.edu.pk',   name: 'Mr. Saleem Jamali',   code: `VIS-${pad(nextVis+10)}`,  type: 'visiting', designation: 'Visiting Lecturer', maxWeekly: 15 },
    { email: 'nadia.arain@smiu.edu.pk',     name: 'Ms. Nadia Arain',     code: `VIS-${pad(nextVis+11)}`,  type: 'visiting', designation: 'Visiting Lecturer', maxWeekly: 15 },
    { email: 'arsalan.khoso@smiu.edu.pk',   name: 'Mr. Arsalan Khoso',   code: `VIS-${pad(nextVis+12)}`,  type: 'visiting', designation: 'Visiting Lecturer', maxWeekly: 15 },
    { email: 'sana.rajput@smiu.edu.pk',     name: 'Ms. Sana Rajput',     code: `VIS-${pad(nextVis+13)}`,  type: 'visiting', designation: 'Visiting Lecturer', maxWeekly: 15 },
    { email: 'farrukh.samo@smiu.edu.pk',    name: 'Mr. Farrukh Samo',    code: `VIS-${pad(nextVis+14)}`,  type: 'visiting', designation: 'Visiting Lecturer', maxWeekly: 15 },
    { email: 'mehak.chandio@smiu.edu.pk',   name: 'Ms. Mehak Chandio',   code: `VIS-${pad(nextVis+15)}`,  type: 'visiting', designation: 'Visiting Lecturer', maxWeekly: 15 },
    { email: 'usman.talpur@smiu.edu.pk',    name: 'Mr. Usman Talpur',    code: `VIS-${pad(nextVis+16)}`,  type: 'visiting', designation: 'Visiting Lecturer', maxWeekly: 15 },
    { email: 'ramsha.abro@smiu.edu.pk',     name: 'Ms. Ramsha Abro',     code: `VIS-${pad(nextVis+17)}`,  type: 'visiting', designation: 'Visiting Lecturer', maxWeekly: 15 },
    { email: 'kamran.leghari@smiu.edu.pk',  name: 'Mr. Kamran Leghari',  code: `VIS-${pad(nextVis+18)}`,  type: 'visiting', designation: 'Visiting Lecturer', maxWeekly: 15 },
    { email: 'hafsa.magsi@smiu.edu.pk',     name: 'Ms. Hafsa Magsi',     code: `VIS-${pad(nextVis+19)}`,  type: 'visiting', designation: 'Visiting Lecturer', maxWeekly: 15 },
    { email: 'danish.solangi@smiu.edu.pk',  name: 'Mr. Danish Solangi',  code: `VIS-${pad(nextVis+20)}`,  type: 'visiting', designation: 'Visiting Lecturer', maxWeekly: 15 },
    { email: 'amber.bhatti@smiu.edu.pk',    name: 'Ms. Amber Bhatti',    code: `VIS-${pad(nextVis+21)}`,  type: 'visiting', designation: 'Visiting Lecturer', maxWeekly: 15 },
    { email: 'zeshan.rind@smiu.edu.pk',     name: 'Mr. Zeshan Rind',     code: `VIS-${pad(nextVis+22)}`,  type: 'visiting', designation: 'Visiting Lecturer', maxWeekly: 15 },
  ];

  const facultyIdMap = new Map<string, number>();
  const bsitFacultyIds = new Set<number>(); // used to filter the assignment round-robin below
  for (const f of itFacultySpecs) {
    const user = await prisma.user.create({
      data: { name: f.name, email: f.email, passwordHash: await hash('Faculty@123'), role: 'faculty', isActive: true },
    });
    const fac = await prisma.faculty.create({
      data: {
        userId: user.userId, employeeCode: f.code, fullName: f.name,
        designation: f.designation, facultyType: f.type, maxWeeklyHours: f.maxWeekly, isActive: true,
      },
    });
    facultyIdMap.set(f.email, fac.facultyId);
    bsitFacultyIds.add(fac.facultyId);
    await prisma.facultyDepartment.create({
      data: { facultyId: fac.facultyId, departmentId: deptIT.departmentId, isPrimary: true, joinedAt: new Date('2024-08-01') },
    });
    await prisma.facultyWorkloadPolicy.create({
      data: {
        facultyId: fac.facultyId, maxWeeklyHours: f.maxWeekly,
        maxCoursesPerSem: f.type === 'permanent' ? 5 : 4,
        contractStart: f.type !== 'permanent' ? new Date('2024-08-01') : null,
        contractEnd:   f.type === 'visiting'  ? new Date('2025-06-30') : null,
        contractRef:   f.type !== 'permanent' ? `CONTRACT-${f.code}`  : null,
      },
    });
  }
  console.log(`   ${itFacultySpecs.length} BSIT faculty created (6 permanent, 10 visiting, 10 contractual).`);

  // ── 7. Faculty Course Expertise ─────────────────────────────────────────────
  // Every course (26 BSIT-specific + 12 shared reuses) gets at least 2
  // qualified faculty. Coherent subject groupings, not random assignment.
  const expertiseEntries: [string, string[]][] = [
    // Permanent — anchor specializations, each covering the 2 shared gen-ed
    // courses this program needs backup capacity for (spread across all 6
    // so no single permanent hire absorbs all shared-course demand alone).
    ['asif.mahar@smiu.edu.pk',     ['IT-101', 'IT-301', 'IT-403']],
    ['shazia.dahri@smiu.edu.pk',   ['IT-401', 'IT-402', 'IT-501']],
    ['imtiaz.rajput@smiu.edu.pk',  ['IT-201', 'IT-303', 'IT-601']],
    ['sania.jokhio@smiu.edu.pk',   ['IT-404', 'IT-503', 'IT-604']],
    ['waseem.buriro@smiu.edu.pk',  ['IT-602', 'IT-702']],
    ['nazia.sheikh@smiu.edu.pk',   ['IT-102', 'IT-202']],
    // Visiting — second-tier coverage for IT courses + remaining shared courses
    ['fahad.rind@smiu.edu.pk',     ['IT-101', 'IT-102']],
    ['hina.chandio@smiu.edu.pk',   ['IT-201', 'IT-202']],
    ['junaid.samo@smiu.edu.pk',    ['IT-301', 'IT-302']],
    ['ayesha.leghari@smiu.edu.pk', ['IT-303', 'IT-403']],
    ['sohail.abro@smiu.edu.pk',    ['IT-401', 'IT-404']],
    ['mahnoor.talpur@smiu.edu.pk', ['IT-402', 'IT-502']],
    ['kashan.magsi@smiu.edu.pk',   ['IT-503', 'IT-504']],
    ['rabia.khoso@smiu.edu.pk',    ['IT-601', 'IT-603']],
    ['zubair.solangi@smiu.edu.pk', ['IT-602', 'IT-604']],
    ['iqra.brohi@smiu.edu.pk',     ['IT-701', 'IT-702']],
    // Contractual — remaining IT courses + FYP + electives + last shared courses
    ['adeel.panhwar@smiu.edu.pk',  ['IT-703', 'IT-704']],
    ['sadaf.junejo@smiu.edu.pk',   ['IT-705', 'IT-804']],
    ['noman.chandio@smiu.edu.pk',  ['IT-801', 'IT-802']],
    ['zainab.memon@smiu.edu.pk',   ['IT-803', 'IT-604']],
    ['hassan.rajar@smiu.edu.pk',   ['ENG-201', 'ENG-401']],
    ['komal.abbasi@smiu.edu.pk',   ['HUM-101', 'HUM-201']],
    ['bilal.mahesar@smiu.edu.pk',  ['HUM-601']],
    ['sundas.laghari@smiu.edu.pk', ['IT-302', 'IT-503']],
    ['yasir.khaskheli@smiu.edu.pk', ['IT-801', 'IT-802']],
    ['faryal.nizamani@smiu.edu.pk', ['IT-803', 'IT-804']],
  ];
  // Supplementary coverage — a verification pass after the primary list
  // above found 19 courses (all 12 shared MATH/ENG/HUM courses, plus
  // IT-502/504/603/701/703/704/705) with only 1 qualified faculty member.
  // This is exactly the concentration-risk pattern root-caused and fixed
  // in BSCS/BSSE earlier this project — every course listed below gets a
  // second qualified person, added to existing faculty's expertise rather
  // than creating more new hires (their course counts stay within cap).
  const supplementaryEntries: [string, string[]][] = [
    ['kashan.magsi@smiu.edu.pk',   ['IT-502']],
    ['zubair.solangi@smiu.edu.pk', ['IT-504']],
    ['zainab.memon@smiu.edu.pk',   ['IT-603']],
    ['sohail.abro@smiu.edu.pk',    ['IT-701']],
    ['mahnoor.talpur@smiu.edu.pk', ['IT-703']],
    ['hina.chandio@smiu.edu.pk',   ['IT-704']],
    ['junaid.samo@smiu.edu.pk',    ['IT-705']],
  ];
  for (const [email, codes] of supplementaryEntries) expertiseEntries.push([email, codes]);

  const sharedBackupEntries: [string, string[]][] = [
    ['saleem.jamali@smiu.edu.pk',  ['MATH-101']],
    ['nadia.arain@smiu.edu.pk',    ['MATH-201']],
    ['arsalan.khoso@smiu.edu.pk',  ['MATH-301']],
    ['sana.rajput@smiu.edu.pk',    ['MATH-302']],
    ['farrukh.samo@smiu.edu.pk',   ['MATH-501']],
    ['mehak.chandio@smiu.edu.pk',  ['ENG-101']],
    ['usman.talpur@smiu.edu.pk',   ['ENG-201']],
    ['ramsha.abro@smiu.edu.pk',    ['ENG-401']],
    ['kamran.leghari@smiu.edu.pk', ['HUM-101']],
    ['hafsa.magsi@smiu.edu.pk',    ['HUM-201']],
    ['danish.solangi@smiu.edu.pk', ['HUM-601']],
    // HUM-801 lost ALL coverage when bilal.mahesar was narrowed to HUM-601
    // only (he was previously the sole primary for both, which was itself
    // part of the overload) — needs two dedicated people, not one.
    ['amber.bhatti@smiu.edu.pk',   ['HUM-801']],
    ['zeshan.rind@smiu.edu.pk',    ['HUM-801']],
  ];
  for (const [email, codes] of sharedBackupEntries) expertiseEntries.push([email, codes]);

  // Second-round fixes, found by re-running the hour-level simulation after
  // narrowing permanents to IT-only courses: (a) each shared course's
  // dedicated backup person above is now the ONLY holder, since the
  // permanent who used to be primary was removed - needs a genuine second
  // person, not a repeat of the same one; (b) IT-501 was accidentally left
  // with only shazia.dahri after waseem.buriro's line was narrowed.
  const secondRoundFixes: [string, string[]][] = [
    ['waseem.buriro@smiu.edu.pk',  ['IT-501']],
    ['saleem.jamali@smiu.edu.pk',  ['MATH-201']],
    ['nadia.arain@smiu.edu.pk',    ['MATH-301']],
    ['arsalan.khoso@smiu.edu.pk',  ['MATH-302']],
    ['sana.rajput@smiu.edu.pk',    ['MATH-501']],
    ['farrukh.samo@smiu.edu.pk',   ['MATH-101']],
    ['noman.chandio@smiu.edu.pk',   ['ENG-101']],
  ];
  for (const [email, codes] of secondRoundFixes) expertiseEntries.push([email, codes]);

  let expertiseCount = 0;
  for (const [email, codes] of expertiseEntries) {
    const facultyId = facultyIdMap.get(email);
    if (!facultyId) continue;
    for (const code of codes) {
      const courseId = courseMap.get(code);
      if (!courseId) continue;
      await prisma.facultyCourseExpertise.create({ data: { facultyId, courseId } });
      expertiseCount++;
    }
  }
  console.log(`   ${expertiseCount} BSIT faculty-course expertise entries created.`);

  // ── 8. Faculty Availability ──────────────────────────────────────────────────
  // Same variety-of-patterns approach as seed.ts's BSCS/SE availability,
  // derived from the actual atomic grid (not a hardcoded assumption) —
  // queries active TimeSlots directly, same pattern seed.ts itself uses.
  const allTimeSlots = await prisma.timeSlot.findMany({ select: { slotId: true, dayOfWeek: true, startTime: true } });
  const slotIdsForRange = (day: string, startHour: number, endHourExclusive: number): number[] => {
    const found = allTimeSlots.filter((s) => {
      if (s.dayOfWeek !== day) return false;
      const h = s.startTime.getUTCHours();
      return h >= startHour && h < endHourExclusive;
    });
    return found.map((s) => s.slotId);
  };
  const MORNING_START = 8, MORNING_END = 15;   // matches the scheduler's own MORNING/EVENING boundary (15:00)
  const EVENING_START = 15, EVENING_END = 20;
  const allDays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];

  type AvailabilitySpec = {
    fullDaysOff?:    string[];
    morningOffDays?: string[];
    eveningOffDays?: string[];
    morningOnly?:    boolean;
    eveningOnly?:    boolean;
  };
  async function applyAvailability(facultyId: number, spec: AvailabilitySpec): Promise<void> {
    const unavailable: number[] = [];
    for (const day of spec.fullDaysOff ?? []) {
      unavailable.push(...slotIdsForRange(day, MORNING_START, MORNING_END), ...slotIdsForRange(day, EVENING_START, EVENING_END));
    }
    for (const day of spec.morningOffDays ?? []) unavailable.push(...slotIdsForRange(day, MORNING_START, MORNING_END));
    for (const day of spec.eveningOffDays ?? []) unavailable.push(...slotIdsForRange(day, EVENING_START, EVENING_END));
    if (spec.morningOnly) for (const day of allDays) unavailable.push(...slotIdsForRange(day, EVENING_START, EVENING_END));
    if (spec.eveningOnly) for (const day of allDays) unavailable.push(...slotIdsForRange(day, MORNING_START, MORNING_END));
    const uniqueSlotIds = Array.from(new Set(unavailable));
    for (const slotId of uniqueSlotIds) {
      await prisma.facultyAvailability.create({ data: { facultyId, slotId, availabilityType: 'unavailable' } });
    }
  }

  const availabilitySpecs: [string, AvailabilitySpec][] = [
    ['asif.mahar@smiu.edu.pk',     { fullDaysOff: ['Monday'] }],
    ['shazia.dahri@smiu.edu.pk',   { morningOffDays: ['Tuesday'] }],
    ['imtiaz.rajput@smiu.edu.pk',  { eveningOffDays: ['Wednesday'] }],
    ['sania.jokhio@smiu.edu.pk',   { morningOnly: true }],
    ['waseem.buriro@smiu.edu.pk',  { fullDaysOff: ['Friday'] }],
    ['nazia.sheikh@smiu.edu.pk',   { eveningOnly: true }],
    ['fahad.rind@smiu.edu.pk',     { morningOffDays: ['Thursday'] }],
    ['hina.chandio@smiu.edu.pk',   { fullDaysOff: ['Wednesday'] }],
    ['junaid.samo@smiu.edu.pk',    { eveningOffDays: ['Monday'] }],
    ['ayesha.leghari@smiu.edu.pk', { morningOnly: true }],
    ['sohail.abro@smiu.edu.pk',    { morningOffDays: ['Monday'] }],
    ['mahnoor.talpur@smiu.edu.pk', { eveningOffDays: ['Tuesday'] }],
    ['kashan.magsi@smiu.edu.pk',   { fullDaysOff: ['Thursday'] }],
    ['rabia.khoso@smiu.edu.pk',    {} ],
    ['zubair.solangi@smiu.edu.pk', { eveningOnly: true }],
    ['iqra.brohi@smiu.edu.pk',     { fullDaysOff: ['Friday'] }],
    ['adeel.panhwar@smiu.edu.pk',  { morningOffDays: ['Tuesday', 'Thursday'] }],
    ['sadaf.junejo@smiu.edu.pk',   { eveningOffDays: ['Wednesday'] }],
    ['noman.chandio@smiu.edu.pk',  { fullDaysOff: ['Monday'] }],
    ['zainab.memon@smiu.edu.pk',   { morningOnly: true }],
    ['hassan.rajar@smiu.edu.pk',   { eveningOffDays: ['Thursday'] }],
    ['komal.abbasi@smiu.edu.pk',   {} ],
    ['bilal.mahesar@smiu.edu.pk',  { fullDaysOff: ['Wednesday'] }],
    ['sundas.laghari@smiu.edu.pk', { eveningOffDays: ['Monday'] }],
    ['yasir.khaskheli@smiu.edu.pk', { fullDaysOff: ['Tuesday'] }],
    ['faryal.nizamani@smiu.edu.pk', {} ],
    ['saleem.jamali@smiu.edu.pk',  { fullDaysOff: ['Monday'] }],
    ['nadia.arain@smiu.edu.pk',    { morningOffDays: ['Tuesday'] }],
    ['arsalan.khoso@smiu.edu.pk',  { eveningOffDays: ['Wednesday'] }],
    ['sana.rajput@smiu.edu.pk',    { morningOnly: true }],
    ['farrukh.samo@smiu.edu.pk',   { fullDaysOff: ['Friday'] }],
    ['mehak.chandio@smiu.edu.pk',  { eveningOnly: true }],
    ['usman.talpur@smiu.edu.pk',   { morningOffDays: ['Thursday'] }],
    ['ramsha.abro@smiu.edu.pk',    { fullDaysOff: ['Wednesday'] }],
    ['kamran.leghari@smiu.edu.pk', { eveningOffDays: ['Monday'] }],
    ['hafsa.magsi@smiu.edu.pk',    { morningOnly: true }],
    ['danish.solangi@smiu.edu.pk', { fullDaysOff: ['Thursday'] }],
    ['amber.bhatti@smiu.edu.pk',   {} ],
    ['zeshan.rind@smiu.edu.pk',    { eveningOffDays: ['Tuesday'] }],
  ];
  for (const [email, spec] of availabilitySpecs) {
    const facultyId = facultyIdMap.get(email);
    if (facultyId) await applyAvailability(facultyId, spec);
  }
  console.log(`   Faculty availability populated for all ${itFacultySpecs.length} BSIT faculty.`);

  // ── 9. CurriculumCourse mappings ─────────────────────────────────────────────
  const itSemesterCourses: Record<number, string[]> = {
    1: ['IT-101', 'IT-102', 'MATH-101', 'ENG-101', 'HUM-101'],
    2: ['IT-201', 'IT-202', 'MATH-201', 'ENG-201', 'HUM-201'],
    3: ['IT-301', 'IT-302', 'IT-303', 'MATH-301', 'MATH-302'],
    4: ['IT-401', 'IT-402', 'IT-403', 'IT-404', 'ENG-401'],
    5: ['IT-501', 'IT-502', 'IT-503', 'IT-504', 'MATH-501'],
    6: ['IT-601', 'IT-602', 'IT-603', 'IT-604', 'HUM-601'],
    7: ['IT-701', 'IT-702', 'IT-703', 'IT-704', 'IT-705'],
    8: ['IT-801', 'IT-802', 'IT-803', 'IT-804', 'HUM-801'],
  };
  let curriculumCourseTotal = 0;
  for (const [semStr, codes] of Object.entries(itSemesterCourses)) {
    const semesterNumber = Number(semStr);
    for (const code of codes) {
      const courseId = courseMap.get(code);
      if (!courseId) continue;
      await prisma.curriculumCourse.create({
        data: {
          curriculumId: curriculumIT.curriculumId, courseId, semesterNumber,
          isElective: code === 'IT-705' || code === 'IT-804',
        },
      });
      curriculumCourseTotal++;
    }
  }
  console.log(`   ${curriculumCourseTotal} BSIT curriculum-course mappings created.`);

  // ── 10. Section-Course Assignments (round-robin, BSIT faculty only) ─────────
  // Same round-robin algorithm as seed.ts's BSCS/SE assignment loops, but the
  // candidate pool is filtered to bsitFacultyIds only (see the design-decision
  // comment at the top of this file) — a shared course's EXISTING BSCS/BSSE
  // faculty are never candidates here, only BSIT's own new hires who also
  // have expertise in that shared courseId.
  const expertiseRows = await prisma.facultyCourseExpertise.findMany({
    where: { facultyId: { in: Array.from(bsitFacultyIds) } },
    include: { faculty: { select: { facultyId: true, facultyType: true, isActive: true } } },
  });
  const courseExpertiseMap = new Map<number, { facultyId: number; facultyType: string }[]>();
  for (const row of expertiseRows) {
    if (!row.faculty.isActive) continue;
    const existing = courseExpertiseMap.get(row.courseId) ?? [];
    existing.push({ facultyId: row.faculty.facultyId, facultyType: row.faculty.facultyType });
    courseExpertiseMap.set(row.courseId, existing);
  }

  const itSections = await prisma.section.findMany({
    where: { curriculumId: curriculumIT.curriculumId, isActive: true },
    orderBy: [{ semesterNumber: 'asc' }, { sectionLabel: 'asc' }],
  });

  const maxUniqueCourses: Record<'permanent' | 'visiting' | 'contractual', number> = {
    permanent: 5, visiting: 4, contractual: 4,
  };
  const facultyUniqueCourses = new Map<number, Set<number>>(); // fresh — BSIT faculty start with zero prior load
  const courseRRIndex = new Map<number, number>();
  let assignmentTotal = 0;
  let unassignedCount = 0;

  for (const section of itSections) {
    const courses = itSemesterCourses[section.semesterNumber];
    if (!courses) continue;

    for (const code of courses) {
      const courseId = courseMap.get(code);
      if (!courseId) continue;

      const candidates = courseExpertiseMap.get(courseId) ?? [];
      const startIdx = courseRRIndex.get(courseId) ?? 0;
      let assignedFacultyId: number | null = null;

      for (let i = 0; i < candidates.length; i++) {
        const candidate = candidates[(startIdx + i) % candidates.length];
        const facultyCourseSet = facultyUniqueCourses.get(candidate.facultyId) ?? new Set<number>();
        const alreadyTeaching = facultyCourseSet.has(courseId);
        const currentUnique   = facultyCourseSet.size;
        const cap = maxUniqueCourses[candidate.facultyType as 'permanent' | 'visiting' | 'contractual'] ?? 4;

        if (alreadyTeaching || currentUnique < cap) {
          assignedFacultyId = candidate.facultyId;
          facultyCourseSet.add(courseId);
          facultyUniqueCourses.set(candidate.facultyId, facultyCourseSet);
          courseRRIndex.set(courseId, (startIdx + i + 1) % candidates.length);
          break;
        }
      }

      if (!assignedFacultyId) {
        unassignedCount++;
        console.warn(`   ⚠  No BSIT faculty available for ${code} in Sem ${section.semesterNumber}-${section.sectionLabel} (all at cap)`);
      }

      await prisma.sectionCourseAssignment.create({
        data: { sessionId: session.sessionId, sectionId: section.sectionId, courseId, facultyId: assignedFacultyId ?? undefined },
      });
      assignmentTotal++;
    }
  }
  console.log(
    `   ${assignmentTotal} BSIT section-course assignments created` +
    (unassignedCount > 0 ? ` (${unassignedCount} without faculty — all at workload cap)` : '.'),
  );

  // ── 11. Feasibility report ────────────────────────────────────────────────────
  console.log('\n📊  BSIT Feasibility Report\n');

  const hoursPerSection = (spec: CourseSpec) => spec.type === 'hybrid' ? 4 : 3;
  let theoryHours = 0, labHours = 0;
  for (const spec of itCourseSpecs) {
    const sections = 3;
    if (spec.type === 'hybrid') { theoryHours += 3 * sections; labHours += 1 * sections; }
    else theoryHours += hoursPerSection(spec) * sections;
  }
  let sharedHours = 0;
  const sharedHoursPerCourse: Record<string, number> = {
    'MATH-101': 3, 'MATH-201': 3, 'MATH-301': 3, 'MATH-302': 3, 'MATH-501': 3,
    'ENG-101': 3, 'ENG-201': 3, 'ENG-401': 3,
    'HUM-101': 2, 'HUM-201': 2, 'HUM-601': 3, 'HUM-801': 3,
  };
  for (const code of sharedCourseCodes) sharedHours += (sharedHoursPerCourse[code] ?? 3) * 3; // BSIT's own 3 sections of each
  const totalDemand = theoryHours + labHours + sharedHours;

  const totalCapacity = itFacultySpecs.reduce((sum, f) => sum + f.maxWeekly, 0);

  const coursesNeedingCoverage = [...itCourseSpecs.map((s) => s.code), ...sharedCourseCodes];
  const coverageCounts = coursesNeedingCoverage.map((code) => {
    const courseId = courseMap.get(code);
    return courseId ? (courseExpertiseMap.get(courseId)?.length ?? 0) : 0;
  });
  const coveredWith2Plus = coverageCounts.filter((c) => c >= 2).length;
  const insufficientCoverage = coveredWith2Plus === coursesNeedingCoverage.length ? 0 : coursesNeedingCoverage.length - coveredWith2Plus;

  const activeSlotAgg = await prisma.timeSlot.aggregate({ where: { isActive: true }, _sum: { durationMins: true } });
  const weeklySlotCapacityHours = (activeSlotAgg._sum.durationMins ?? 0) / 60;

  console.log('BSIT weekly teaching demand:');
  console.log(`- Theory sessions: ${theoryHours}h`);
  console.log(`- Lab sessions: ${labHours}h`);
  console.log(`- Shared course sections (BSIT's own 3 sections each): ${sharedHours}h`);
  console.log(`- Total required teaching hours: ${totalDemand}h\n`);

  console.log('Faculty capacity:');
  console.log(`- Total qualified capacity: ${totalCapacity}h`);
  console.log(`- Expected utilization: ${((totalDemand / totalCapacity) * 100).toFixed(1)}%`);
  console.log(`- Capacity buffer: ${(((totalCapacity - totalDemand) / totalDemand) * 100).toFixed(1)}%\n`);

  console.log('Room capacity:');
  console.log(`- Lecture/general rooms: ${itRooms.filter(r => r.type !== 'lab').reduce((n,r)=>n+r.nums.length,0)}`);
  console.log(`- Lab rooms: ${itRooms.filter(r => r.type === 'lab').reduce((n,r)=>n+r.nums.length,0)}`);
  console.log(`- Maximum simultaneous BSIT sections: 3 (one per shift-slot at any given time within BSIT's own sections)\n`);

  console.log('Required sessions:');
  console.log(`- Total required sessions: ${assignmentTotal}`);
  console.log(`- Available weekly time-slot capacity: ${weeklySlotCapacityHours}h (shared grid, not BSIT-exclusive)\n`);

  console.log('Expertise coverage:');
  console.log(`- Courses with 2+ qualified faculty: ${coveredWith2Plus}/${coursesNeedingCoverage.length}`);
  console.log(`- Courses with insufficient faculty coverage: ${insufficientCoverage}\n`);

  console.log('✅  BSIT seed complete.');
  console.log(`   Session #${session.sessionId} (${currentTerm.label}) — BSIT data added alongside existing BSCS/BSSE data.`);
  console.log('   Re-run the Scheduling Session to include BSIT in the next GA run.');
}

main()
  .catch((e) => {
    console.error('BSIT seed failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });