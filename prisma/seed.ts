/**
 * prisma/seed.ts
 *
 * SMIU — BS Computer Science (HEC Sindh)
 * Realistic seed data for the AUTTSS timetable scheduling system.
 *
 * Run with:
 *   npx prisma db seed
 *
 * Prerequisites:
 *   package.json → "prisma": { "seed": "ts-node --compiler-options {\"module\":\"CommonJS\"} prisma/seed.ts" }
 */

import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

// ── Utility ───────────────────────────────────────────────────────────────────

async function hash(plain: string): Promise<string> {
  return bcrypt.hash(plain, 12);
}

// ── Main ──────────────────────────────────────────────────────────────────────

async function main() {
  console.log('🌱  Starting SMIU BS-CS seed…');

  // ── 0. Wipe in FK-safe order ────────────────────────────────────────────────
  await prisma.facultyAvailability.deleteMany({});
  await prisma.sectionCourseAssignment.deleteMany({});
  await prisma.softConstraintConfig.deleteMany({});
  await prisma.timetableEntry.deleteMany({});
  await prisma.timetableVersionEntry.deleteMany({});
  await prisma.timetableVersion.deleteMany({});
  await prisma.timetableStaging.deleteMany({});
  await prisma.schedulingSession.deleteMany({});
  await prisma.publishedTimetable.deleteMany({});
  await prisma.coursePrerequisite.deleteMany({});
  await prisma.facultyCourseExpertise.deleteMany({});
  await prisma.facultyDepartment.deleteMany({});
  await prisma.section.deleteMany({});
  await prisma.curriculum.deleteMany({});
  await prisma.program.deleteMany({});
  await prisma.course.deleteMany({});
  await prisma.courseSessionRule.deleteMany({});
  await prisma.timeSlot.deleteMany({});
  await prisma.academicTerm.deleteMany({});
  await prisma.room.deleteMany({});
  await prisma.building.deleteMany({});
  await prisma.faculty.deleteMany({});
  // Keep admin user; only wipe faculty/student users
  await prisma.user.deleteMany({ where: { role: { not: 'admin' } } });
  console.log('   Cleared existing data.');

  // ── 1. Admin user (upsert — safe to re-run) ─────────────────────────────────
  await prisma.user.upsert({
    where:  { email: 'admin@smiu.edu.pk' },
    update: {},
    create: {
      email:        'admin@smiu.edu.pk',
      passwordHash: await hash('Admin@123'),
      role:         'admin',
      isActive:     true,
      name:         'System Administrator', // FIX: Added required 'name' field
    },
  });
  console.log('   Admin user ready.');

  // ── 2. Department ────────────────────────────────────────────────────────────
  const dept = await prisma.department.upsert({
    where:  { code: 'CS' },
    update: {},
    create: { name: 'Computer Science', code: 'CS' },
  });

  // ── 3. Program ────────────────────────────────────────────────────────────────
  const program = await prisma.program.upsert({
    where:  { code: 'BSCS' },
    update: {},
    create: {
      departmentId:   dept.departmentId,
      name:           'Bachelor of Science in Computer Science',
      code:           'BSCS',
      totalSemesters: 8,
      isActive:       true,
    },
  });

  // ── 4. Curriculum ─────────────────────────────────────────────────────────────
  const curriculum = await prisma.curriculum.create({
    data: {
      programId:     program.programId,
      versionLabel:  'HEC-2024',
      effectiveFrom: new Date('2024-08-01'),
      isActive:      true,
    },
  });

  // ── 5. Academic Term ──────────────────────────────────────────────────────────
  await prisma.academicTerm.create({
    data: {
      label:     'Fall 2024',
      startDate: new Date('2024-09-01'),
      endDate:   new Date('2025-01-31'),
      isCurrent: true,
    },
  });

  // ── 6. Buildings ─────────────────────────────────────────────────────────────
  const itTower    = await prisma.building.create({ data: { name: 'IT Tower',     code: 'IT'   } });
  const talpurHouse = await prisma.building.create({ data: { name: 'Talpur House', code: 'TH'  } });
  const mainBuilding = await prisma.building.create({ data: { name: 'Main Building', code: 'MB' } });

  // ── 7. Rooms ─────────────────────────────────────────────────────────────────
  // IT Tower: 6 rooms per floor, 5 floors → mix of lecture halls and labs
  const itRooms: { floor: string; nums: string[]; type: 'lecture_hall' | 'lab' }[] = [
    { floor: '1', nums: ['IT-100','IT-101','IT-102','IT-103','IT-104','IT-105'], type: 'lecture_hall' },
    { floor: '2', nums: ['IT-200','IT-201','IT-202','IT-203','IT-204','IT-205'], type: 'lecture_hall' },
    { floor: '3', nums: ['IT-300','IT-301','IT-302','IT-303','IT-304','IT-305'], type: 'lab'          },
    { floor: '4', nums: ['IT-400','IT-401','IT-402','IT-403','IT-404','IT-405'], type: 'lab'          },
    { floor: '5', nums: ['IT-500','IT-501','IT-502','IT-503','IT-504','IT-505'], type: 'lecture_hall' },
  ];
  for (const { nums, type } of itRooms) {
    for (const num of nums) {
      await prisma.room.create({
        data: { roomNumber: num, buildingId: itTower.buildingId, roomType: type, capacity: 40, isActive: true },
      });
    }
  }

  // Talpur House: CR-101 to CR-110 → lecture halls
  for (let i = 101; i <= 110; i++) {
    await prisma.room.create({
      data: { roomNumber: `CR-${i}`, buildingId: talpurHouse.buildingId, roomType: 'lecture_hall', capacity: 40, isActive: true },
    });
  }

  // Main Building: A01 to A10 → lecture halls
  for (let i = 1; i <= 10; i++) {
    await prisma.room.create({
      data: { roomNumber: `A${String(i).padStart(2,'0')}`, buildingId: mainBuilding.buildingId, roomType: 'lecture_hall', capacity: 40, isActive: true },
    });
  }
  console.log('   Buildings and rooms created.');

  // ── 8. Time Slots (Mon–Fri, 3-hour blocks: 08:00, 11:00, 14:00) ─────────────
  const days: ('Monday'|'Tuesday'|'Wednesday'|'Thursday'|'Friday')[] =
    ['Monday','Tuesday','Wednesday','Thursday','Friday'];
  const periods = [
    { start: '08:00', end: '11:00', label: '08:00–11:00' },
    { start: '11:00', end: '14:00', label: '11:00–14:00' },
    { start: '14:00', end: '17:00', label: '14:00–17:00' },
  ];
  for (const day of days) {
    for (const p of periods) {
      const [sh, sm] = p.start.split(':').map(Number);
      const [eh, em] = p.end.split(':').map(Number);
      const startDt  = new Date(0); startDt.setUTCHours(sh, sm, 0, 0);
      const endDt    = new Date(0); endDt.setUTCHours(eh, em, 0, 0);
      await prisma.timeSlot.create({
        data: {
          dayOfWeek:    day,
          startTime:    startDt,
          endTime:      endDt,
          slotLabel:    `${day} ${p.label}`,
          durationMins: 180,
          isActive:     true,
        },
      });
    }
  }
  console.log('   Time slots created (15 slots × 3h).');

   // ── 9. Course Session Rules ───────────────────────────────────────────────────
  //
  // Rule 1 — pure theory (3-0): 1 theory session × 180 min
  await prisma.courseSessionRule.create({
    data: {
      courseType:      'pure_theory',
      creditTheory:    3,
      creditLab:       0,
      entryType:       'theory',
      sessionsPerWeek: 1,
      durationMins:    180,
      roomTypeRequired: 'any',
    },
  });
  // Rule 2 — hybrid theory component (2-1): 1 theory session × 180 min
  await prisma.courseSessionRule.create({
    data: {
      courseType:      'hybrid',
      creditTheory:    2,
      creditLab:       1,
      entryType:       'theory',
      sessionsPerWeek: 1,
      durationMins:    180,
      roomTypeRequired: 'lecture_hall',
    },
  });
  // Rule 3 — hybrid lab component (2-1): 1 lab session × 180 min
  await prisma.courseSessionRule.create({
    data: {
      courseType:      'hybrid',
      creditTheory:    2,
      creditLab:       1,
      entryType:       'lab',
      sessionsPerWeek: 1,
      durationMins:    180,
      roomTypeRequired: 'lab',
    },
  });
  // Rule 4 — short course (2-0): 1 theory session × 120 min  ← NEW
  await prisma.courseSessionRule.create({
    data: {
      courseType:      'short_course',
      creditTheory:    2,
      creditLab:       0,
      entryType:       'theory',
      sessionsPerWeek: 1,
      durationMins:    180,
      roomTypeRequired: 'any',
    },
  });
  console.log('   Course session rules created.');

  // ── 10. Courses ──────────────────────────────────────────────────────────────
  // Format: code, name, creditTheory, creditLab, courseType
  // HEC standard: 3-credit = pure_theory; lab courses = hybrid (2+1)
  const courseData = [
    // Semester 1
    { code: 'CS-101', name: 'Programming Fundamentals',                          ct: 3, cl: 0, type: 'pure_theory' as const },
    { code: 'CS-102', name: 'Introduction to Information & Communication Technology', ct: 3, cl: 0, type: 'pure_theory' as const },
    { code: 'MATH-101', name: 'Calculus & Analytical Geometry',                  ct: 3, cl: 0, type: 'pure_theory' as const },
    { code: 'ENG-101', name: 'English Composition & Comprehension',              ct: 3, cl: 0, type: 'pure_theory' as const },
    { code: 'HUM-101', name: 'Pakistan Studies',                                  ct: 2, cl: 0, type: 'short_course' as const },
    // Semester 2
    { code: 'CS-201', name: 'Object Oriented Programming',                       ct: 3, cl: 0, type: 'pure_theory' as const },
    { code: 'CS-202', name: 'Digital Logic Design',                               ct: 2, cl: 1, type: 'hybrid' as const },
    { code: 'MATH-201', name: 'Discrete Structures',                              ct: 3, cl: 0, type: 'pure_theory' as const },
    { code: 'ENG-201', name: 'Communication & Presentation Skills',              ct: 3, cl: 0, type: 'pure_theory' as const },
    { code: 'HUM-201', name: 'Islamic Studies / Ethics',                          ct: 2, cl: 0, type: 'short_course' as const },
    // Semester 3
    { code: 'CS-301', name: 'Data Structures & Algorithms',                      ct: 3, cl: 0, type: 'pure_theory' as const },
    { code: 'CS-302', name: 'Database Systems',                                   ct: 2, cl: 1, type: 'hybrid' as const },
    { code: 'CS-303', name: 'Computer Organization & Assembly Language',         ct: 2, cl: 1, type: 'hybrid' as const },
    { code: 'MATH-301', name: 'Linear Algebra',                                   ct: 3, cl: 0, type: 'pure_theory' as const },
    { code: 'MATH-302', name: 'Probability & Statistics',                         ct: 3, cl: 0, type: 'pure_theory' as const },
    // Semester 4
    { code: 'CS-401', name: 'Design & Analysis of Algorithms',                   ct: 3, cl: 0, type: 'pure_theory' as const },
    { code: 'CS-402', name: 'Operating Systems',                                  ct: 3, cl: 0, type: 'pure_theory' as const },
    { code: 'CS-403', name: 'Software Engineering',                               ct: 3, cl: 0, type: 'pure_theory' as const },
    { code: 'CS-404', name: 'Theory of Automata',                                 ct: 3, cl: 0, type: 'pure_theory' as const },
    { code: 'ENG-401', name: 'Technical & Business Writing',                     ct: 3, cl: 0, type: 'pure_theory' as const },
    // Semester 5
    { code: 'CS-501', name: 'Computer Networks',                                  ct: 3, cl: 0, type: 'pure_theory' as const },
    { code: 'CS-502', name: 'Web Engineering',                                    ct: 2, cl: 1, type: 'hybrid' as const },
    { code: 'CS-503', name: 'Human Computer Interaction',                         ct: 3, cl: 0, type: 'pure_theory' as const },
    { code: 'CS-504', name: 'Artificial Intelligence',                            ct: 3, cl: 0, type: 'pure_theory' as const },
    { code: 'MATH-501', name: 'Numerical Computing',                              ct: 3, cl: 0, type: 'pure_theory' as const },
    // Semester 6
    { code: 'CS-601', name: 'Compiler Construction',                              ct: 3, cl: 0, type: 'pure_theory' as const },
    { code: 'CS-602', name: 'Information Security',                               ct: 3, cl: 0, type: 'pure_theory' as const },
    { code: 'CS-603', name: 'Mobile Application Development',                    ct: 2, cl: 1, type: 'hybrid' as const },
    { code: 'CS-604', name: 'Data Science',                                       ct: 3, cl: 0, type: 'pure_theory' as const },
    { code: 'HUM-601', name: 'Professional Practices',                            ct: 3, cl: 0, type: 'pure_theory' as const },
    // Semester 7
    { code: 'CS-701', name: 'Final Year Project-I',                               ct: 3, cl: 0, type: 'pure_theory' as const },
    { code: 'CS-702', name: 'Machine Learning',                                   ct: 3, cl: 0, type: 'pure_theory' as const },
    { code: 'CS-703', name: 'Cloud Computing',                                    ct: 3, cl: 0, type: 'pure_theory' as const },
    { code: 'CS-704', name: 'Parallel & Distributed Computing',                  ct: 3, cl: 0, type: 'pure_theory' as const },
    { code: 'CS-705', name: 'Elective-I',                                         ct: 3, cl: 0, type: 'pure_theory' as const },
    // Semester 8
    { code: 'CS-801', name: 'Final Year Project-II',                              ct: 3, cl: 0, type: 'pure_theory' as const },
    { code: 'CS-802', name: 'DevOps',                                             ct: 2, cl: 1, type: 'hybrid' as const },
    { code: 'CS-803', name: 'Deep Learning',                                      ct: 3, cl: 0, type: 'pure_theory' as const },
    { code: 'CS-804', name: 'Elective-II',                                        ct: 3, cl: 0, type: 'pure_theory' as const },
    { code: 'HUM-801', name: 'Entrepreneurship',                                  ct: 3, cl: 0, type: 'pure_theory' as const },
  ];

  const courseMap = new Map<string, number>(); // code → courseId
  for (const c of courseData) {
    const created = await prisma.course.create({
      data: {
        departmentId: dept.departmentId,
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
  console.log(`   ${courseData.length} courses created.`);

  // ── 11. Prerequisites ─────────────────────────────────────────────────────────
  const prereqs: [string, string][] = [
    // [course, prerequisite]
    ['CS-201', 'CS-101'],   // OOP → Programming Fundamentals
    ['CS-301', 'CS-201'],   // DSA → OOP
    ['CS-302', 'CS-101'],   // Database → Programming Fundamentals
    ['CS-303', 'CS-202'],   // CO&AL → Digital Logic Design
    ['CS-401', 'CS-301'],   // DAA → DSA
    ['CS-402', 'CS-303'],   // OS → CO&AL
    ['CS-403', 'CS-301'],   // SE → DSA
    ['CS-404', 'MATH-201'], // Automata → Discrete Structures
    ['CS-501', 'CS-402'],   // Networks → OS
    ['CS-502', 'CS-302'],   // Web Eng → Database Systems
    ['CS-601', 'CS-404'],   // Compiler → Automata
    ['CS-702', 'CS-504'],   // ML → AI
    ['CS-703', 'CS-501'],   // Cloud → Networks
    ['CS-803', 'CS-702'],   // Deep Learning → ML
    ['CS-801', 'CS-701'],   // FYP-II → FYP-I
  ];
  for (const [course, pre] of prereqs) {
    const courseId = courseMap.get(course);
    const preId    = courseMap.get(pre);
    if (courseId && preId) {
      await prisma.coursePrerequisite.create({
        data: { courseId, prerequisiteCourseId: preId },
      });
    }
  }
  console.log('   Prerequisites created.');

  // ── 12. Sections (8 semesters × 3 sections = 24 sections) ───────────────────
  const shifts: { label: 'A' | 'B' | 'C'; shift: 'MORNING' | 'EVENING' }[] = [
    { label: 'A', shift: 'MORNING' },
    { label: 'B', shift: 'MORNING' },
    { label: 'C', shift: 'EVENING' },
  ];
  for (let sem = 1; sem <= 8; sem++) {
    for (const s of shifts) {
      await prisma.section.create({
        data: {
          curriculumId:   curriculum.curriculumId,
          semesterNumber: sem,
          sectionLabel:   s.label,
          shift:          s.shift,
          enrollmentCount: 35,
          isActive:       true,
        },
      });
    }
  }
  console.log('   24 sections created (8 semesters × 3 sections).');

  // ── 13. Faculty Users + Faculty Records ──────────────────────────────────────
  // 15 faculty members: 6 permanent, 5 visiting, 4 contractual
  type FacultySpec = {
    email: string; name: string; code: string;
    type: 'permanent' | 'visiting' | 'contractual';
    designation: string; maxWeekly: number;
  };

  const facultySpecs: FacultySpec[] = [
    // Permanent (5 courses, 20 weekly hours — HEC allows up to 5 for senior faculty)
    { email: 'ahmed.ali@smiu.edu.pk',     name: 'Dr. Ahmed Ali',         code: 'EMP-001', type: 'permanent',   designation: 'Associate Professor', maxWeekly: 20 },
    { email: 'sana.shaikh@smiu.edu.pk',   name: 'Dr. Sana Shaikh',       code: 'EMP-002', type: 'permanent',   designation: 'Assistant Professor', maxWeekly: 20 },
    { email: 'tariq.memon@smiu.edu.pk',   name: 'Dr. Tariq Memon',       code: 'EMP-003', type: 'permanent',   designation: 'Associate Professor', maxWeekly: 20 },
    { email: 'ayesha.khan@smiu.edu.pk',   name: 'Ms. Ayesha Khan',       code: 'EMP-004', type: 'permanent',   designation: 'Lecturer',            maxWeekly: 20 },
    { email: 'usman.raza@smiu.edu.pk',    name: 'Dr. Usman Raza',        code: 'EMP-005', type: 'permanent',   designation: 'Professor',           maxWeekly: 20 },
    { email: 'fatima.qureshi@smiu.edu.pk',name: 'Ms. Fatima Qureshi',    code: 'EMP-006', type: 'permanent',   designation: 'Lecturer',            maxWeekly: 20 },
    // Visiting (4 courses, 15 weekly hours)
    { email: 'imran.hussain@smiu.edu.pk', name: 'Mr. Imran Hussain',     code: 'VIS-001', type: 'visiting',    designation: 'Visiting Lecturer',   maxWeekly: 15 },
    { email: 'nadia.soomro@smiu.edu.pk',  name: 'Ms. Nadia Soomro',      code: 'VIS-002', type: 'visiting',    designation: 'Visiting Lecturer',   maxWeekly: 15 },
    { email: 'bilal.laghari@smiu.edu.pk', name: 'Mr. Bilal Laghari',     code: 'VIS-003', type: 'visiting',    designation: 'Visiting Lecturer',   maxWeekly: 15 },
    { email: 'zara.talpur@smiu.edu.pk',   name: 'Ms. Zara Talpur',       code: 'VIS-004', type: 'visiting',    designation: 'Visiting Lecturer',   maxWeekly: 15 },
    { email: 'hassan.chandio@smiu.edu.pk',name: 'Mr. Hassan Chandio',    code: 'VIS-005', type: 'visiting',    designation: 'Visiting Lecturer',   maxWeekly: 15 },
    // Contractual (4 courses, 15 weekly hours)
    { email: 'amna.brohi@smiu.edu.pk',    name: 'Ms. Amna Brohi',        code: 'CON-001', type: 'contractual', designation: 'Contractual Lecturer', maxWeekly: 15 },
    { email: 'danish.abro@smiu.edu.pk',   name: 'Mr. Danish Abro',       code: 'CON-002', type: 'contractual', designation: 'Contractual Lecturer', maxWeekly: 15 },
    { email: 'maria.mirza@smiu.edu.pk',   name: 'Ms. Maria Mirza',       code: 'CON-003', type: 'contractual', designation: 'Contractual Lecturer', maxWeekly: 15 },
    { email: 'raheel.khoso@smiu.edu.pk',  name: 'Mr. Raheel Khoso',      code: 'CON-004', type: 'contractual', designation: 'Contractual Lecturer', maxWeekly: 15 },
  ];

  const facultyIdMap = new Map<string, number>(); // email → facultyId

  for (const f of facultySpecs) {
    const user = await prisma.user.create({
      data: {
        email:        f.email,
        passwordHash: await hash('Faculty@123'),
        role:         'faculty',
        isActive:     true,
        name:         f.name, // FIX: Added required 'name' field
      },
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

    // Link all faculty to the CS department as primary
    await prisma.facultyDepartment.create({
      data: {
        facultyId:    fac.facultyId,
        departmentId: dept.departmentId,
        isPrimary:    true,
        joinedAt:     new Date('2022-01-01'),
      },
    });
  }
  console.log(`   ${facultySpecs.length} faculty members created.`);

  // Helper
  const fId = (email: string) => {
    const id = facultyIdMap.get(email);
    if (!id) throw new Error(`Faculty not found: ${email}`);
    return id;
  };
  const cId = (code: string) => {
    const id = courseMap.get(code);
    if (!id) throw new Error(`Course not found: ${code}`);
    return id;
  };

  // ── 14. Faculty Course Expertise ─────────────────────────────────────────────
  // Assign expertise matching academic background; no duplicate (facultyId, courseId) pairs
  // Each faculty gets courses aligned to their specialisation area

  // Expertise table verified against 120-assignment simulation:
  // every course is covered, every faculty stays within their unique-course cap.
  const expertiseEntries: [string, string[]][] = [
    // Dr. Ahmed Ali — Programming, DSA, Algorithms, SE (5 courses)
    ['ahmed.ali@smiu.edu.pk',      ['CS-101','CS-201','CS-301','CS-401','CS-403']],
    // Dr. Sana Shaikh — AI/ML, Data Science, Statistics (5 courses)
    ['sana.shaikh@smiu.edu.pk',    ['CS-504','CS-702','CS-803','CS-604','MATH-302']],
    // Dr. Tariq Memon — Networks, Security, Cloud, Distributed, Elective (5 courses)
    ['tariq.memon@smiu.edu.pk',    ['CS-501','CS-602','CS-703','CS-704','CS-804']],
    // Ms. Ayesha Khan — Database, Web, Mobile, DevOps, Automata (5 courses)
    ['ayesha.khan@smiu.edu.pk',    ['CS-302','CS-502','CS-603','CS-802','CS-404']],
    // Dr. Usman Raza — OS, CO&AL, Compiler, SE, Elective-I (5 courses)
    ['usman.raza@smiu.edu.pk',     ['CS-402','CS-303','CS-601','CS-403','CS-705']],
    // Ms. Fatima Qureshi — HCI, Humanities, ICT, Pakistan Studies (5 courses)
    ['fatima.qureshi@smiu.edu.pk', ['CS-503','HUM-601','HUM-801','CS-102','HUM-101']],
    // Mr. Imran Hussain — Programming, OOP, DSA, ICT (4 courses)
    ['imran.hussain@smiu.edu.pk',  ['CS-101','CS-201','CS-301','CS-102']],
    // Ms. Nadia Soomro — Discrete Math, Automata, Algorithms, Calculus (4 courses)
    ['nadia.soomro@smiu.edu.pk',   ['MATH-201','CS-404','CS-401','MATH-101']],
    // Mr. Bilal Laghari — Database, Web, Mobile, Data Science (4 courses)
    ['bilal.laghari@smiu.edu.pk',  ['CS-302','CS-502','CS-603','CS-604']],
    // Ms. Zara Talpur — AI, ML, Numerical Computing, Probability (4 courses)
    ['zara.talpur@smiu.edu.pk',    ['CS-504','CS-702','MATH-501','MATH-302']],
    // Mr. Hassan Chandio — Networks, Cloud, DevOps, Deep Learning (4 courses)
    ['hassan.chandio@smiu.edu.pk', ['CS-501','CS-703','CS-802','CS-803']],
    // Ms. Amna Brohi — English, Communication, Technical Writing, Ethics (4 courses)
    ['amna.brohi@smiu.edu.pk',     ['ENG-101','ENG-201','ENG-401','HUM-201']],
    // Mr. Danish Abro — Digital Logic, CO&AL, OS, Linear Algebra (4 courses)
    ['danish.abro@smiu.edu.pk',    ['CS-202','CS-303','CS-402','MATH-301']],
    // Ms. Maria Mirza — Data Science, Security, Compiler, Professional Practices (4 courses)
    ['maria.mirza@smiu.edu.pk',    ['CS-604','CS-602','CS-601','HUM-601']],
    // Mr. Raheel Khoso — FYP I & II, Parallel, Elective-I & II (4 courses)
    ['raheel.khoso@smiu.edu.pk',   ['CS-701','CS-801','CS-704','CS-705']],
  ];

  // Track inserted pairs to guarantee no duplicates
  const insertedExpertise = new Set<string>();
  for (const [email, codes] of expertiseEntries) {
    const facultyId = fId(email);
    for (const code of codes) {
      const courseId = cId(code);
      const key = `${facultyId}:${courseId}`;
      if (!insertedExpertise.has(key)) {
        await prisma.facultyCourseExpertise.create({ data: { facultyId, courseId } });
        insertedExpertise.add(key);
      }
    }
  }
  console.log(`   ${insertedExpertise.size} faculty-course expertise entries created.`);

  // ── 15. Scheduling Session ────────────────────────────────────────────────
  // Find the admin user to use as triggeredBy
  const adminUser = await prisma.user.findFirstOrThrow({ where: { role: 'admin' } });

  // Find the Fall 2024 term (isCurrent = true)
  const currentTerm = await prisma.academicTerm.findFirstOrThrow({
    where: { isCurrent: true },
  });

  const session = await prisma.schedulingSession.create({
    data: {
      termId:      currentTerm.termId,
      triggeredBy: adminUser.userId,
      status:      'pending',
      algorithm:   'GA',
    },
  });
  console.log(`   Scheduling session #${session.sessionId} created for ${currentTerm.label}.`);

  // ── 16. Section-Course Assignments ────────────────────────────────────────
  //
  // Semester → course codes (same order as courseData above)
  const semesterCourses: Record<number, string[]> = {
    1: ['CS-101','CS-102','MATH-101','ENG-101','HUM-101'],
    2: ['CS-201','CS-202','MATH-201','ENG-201','HUM-201'],
    3: ['CS-301','CS-302','CS-303','MATH-301','MATH-302'],
    4: ['CS-401','CS-402','CS-403','CS-404','ENG-401'],
    5: ['CS-501','CS-502','CS-503','CS-504','MATH-501'],
    6: ['CS-601','CS-602','CS-603','CS-604','HUM-601'],
    7: ['CS-701','CS-702','CS-703','CS-704','CS-705'],
    8: ['CS-801','CS-802','CS-803','CS-804','HUM-801'],
  };

  // Faculty course caps: permanent ≤ 5 unique courses, visiting/contractual ≤ 4.
  // We track UNIQUE COURSES taught (not assignments) because a faculty member
  // teaching the same course to sections A, B, and C counts as 1 course taught.
  const facultyUniqueCourses = new Map<number, Set<number>>();
  const maxUniqueCourses: Record<'permanent'|'visiting'|'contractual', number> = {
    permanent:   5,
    visiting:    4,
    contractual: 4,
  };

  // Build a lookup: courseId → [ {facultyId, facultyType} ] (qualified faculty)
  // from the expertise entries we just inserted
  const expertiseRows = await prisma.facultyCourseExpertise.findMany({
    include: { faculty: { select: { facultyId: true, facultyType: true, isActive: true } } },
  });
  const courseExpertiseMap = new Map<number, { facultyId: number; facultyType: string }[]>();
  for (const row of expertiseRows) {
    if (!row.faculty.isActive) continue;
    const existing = courseExpertiseMap.get(row.courseId) ?? [];
    existing.push({ facultyId: row.faculty.facultyId, facultyType: row.faculty.facultyType });
    courseExpertiseMap.set(row.courseId, existing);
  }

  // Fetch all sections
  const allSections = await prisma.section.findMany({
    where: { curriculumId: curriculum.curriculumId, isActive: true },
    orderBy: [{ semesterNumber: 'asc' }, { sectionLabel: 'asc' }],
  });

  let assignmentTotal = 0;
  let unassignedFaculty = 0;

  // Round-robin pointer per course so load spreads evenly across sections
  const courseRRIndex = new Map<number, number>();

  for (const section of allSections) {
    const courses = semesterCourses[section.semesterNumber];
    if (!courses) continue;

    for (const code of courses) {
      const courseId = courseMap.get(code);
      if (!courseId) continue;

      // Pick a faculty member with expertise and headroom
      const candidates = courseExpertiseMap.get(courseId) ?? [];

      // Rotate starting point so no single faculty gets all sections
      const startIdx = courseRRIndex.get(courseId) ?? 0;
      let assignedFacultyId: number | null = null;

      for (let i = 0; i < candidates.length; i++) {
        const candidate = candidates[(startIdx + i) % candidates.length];
        // FIX: Removed duplicate 'const cap' declaration and undefined 'maxAssignments' reference.
        // The correct cap logic is already defined below.
        const facultyCourseSet = facultyUniqueCourses.get(candidate.facultyId) ?? new Set<number>();
        const alreadyTeaching  = facultyCourseSet.has(courseId);
        const currentUnique    = facultyCourseSet.size;
        const cap = maxUniqueCourses[candidate.facultyType as 'permanent'|'visiting'|'contractual'] ?? 4;

        if (alreadyTeaching || currentUnique < cap) {
          assignedFacultyId = candidate.facultyId;
          facultyCourseSet.add(courseId);
          facultyUniqueCourses.set(candidate.facultyId, facultyCourseSet);
          // Advance the round-robin pointer for next section
          courseRRIndex.set(courseId, (startIdx + i + 1) % candidates.length);
          break;
        }
      }

      if (!assignedFacultyId) {
        // All qualified faculty are at cap — assign without faculty (GA can handle it)
        unassignedFaculty++;
        console.warn(
          `   ⚠  No faculty available for ${code} in Sem ${section.semesterNumber}-${section.sectionLabel} (all at cap)`
        );
      }

      await prisma.sectionCourseAssignment.create({
        data: {
          sessionId:  session.sessionId,
          sectionId:  section.sectionId,
          courseId,
          facultyId:  assignedFacultyId ?? undefined,
          isElective: code === 'CS-705' || code === 'CS-804',
        },
      });
      assignmentTotal++;
    }
  }

  console.log(
    `   ${assignmentTotal} section-course assignments created` +
    (unassignedFaculty > 0 ? ` (${unassignedFaculty} without faculty — all at workload cap)` : '.'),
  );

  console.log('\n✅  Seed complete. Database is fully ready.');
  console.log(`   Session #${session.sessionId} (${currentTerm.label}) is pending.`);
  console.log('   Open the Scheduling Sessions page and click ▶ to run the GA.');

}

main()
  .catch((e) => {
    console.error('Seed failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });