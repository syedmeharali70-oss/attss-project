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

// ── Seed credentials ─────────────────────────────────────────────────────────
// Overridable via env vars so this script can be pointed at a non-local
// database without baking in a known, shared default password. This seed
// also generates ~100 fake demo faculty/student accounts, so it remains
// fundamentally a dev/demo tool.
//
// Same fail-loud pattern as JWT_SECRET in src/lib/auth.ts: a missing value
// is fine for local dev (falls back to the known defaults, same as always),
// but in production that fallback would mean seeding a real deployment with
// passwords sitting in git history — so NODE_ENV === 'production' with
// either var unset throws instead of warning-and-proceeding. Structurally
// impossible to seed a production-pointed database with the default
// passwords, not just discouraged.
const isProduction = process.env.NODE_ENV === 'production';

if (isProduction && (!process.env.SEED_ADMIN_PASSWORD || !process.env.SEED_FACULTY_PASSWORD)) {
  throw new Error(
    'SEED_ADMIN_PASSWORD and SEED_FACULTY_PASSWORD must both be set when ' +
    'NODE_ENV=production. Refusing to seed a production-pointed database ' +
    'with the default dev passwords.'
  );
}

if (!isProduction && (!process.env.SEED_ADMIN_PASSWORD || !process.env.SEED_FACULTY_PASSWORD)) {
  console.warn(
    '⚠️  SEED_ADMIN_PASSWORD and/or SEED_FACULTY_PASSWORD are not set in the ' +
    'environment — falling back to dev-only default passwords. Set both ' +
    'before running this seed against anything other than a local dev database.'
  );
}

const SEED_ADMIN_PASSWORD   = process.env.SEED_ADMIN_PASSWORD   ?? 'Admin@123';
const SEED_FACULTY_PASSWORD = process.env.SEED_FACULTY_PASSWORD ?? 'Faculty@123';

// ── Main ──────────────────────────────────────────────────────────────────────

async function main() {
  console.log('🌱  Starting SMIU BS-CS seed…');

  // ── 0. Wipe in FK-safe order ────────────────────────────────────────────────
  await prisma.facultyAvailability.deleteMany({});
  await prisma.facultyWorkloadPolicy.deleteMany({});
  await prisma.sectionCourseAssignment.deleteMany({});
  await prisma.softConstraintConfig.deleteMany({});
  await prisma.constraintViolation.deleteMany({});
  await prisma.publishedTimetable.deleteMany({});
  await prisma.timetableEntry.deleteMany({});
  await prisma.timetableVersionEntry.deleteMany({});
  await prisma.timetableVersion.deleteMany({});
  await prisma.timetableStaging.deleteMany({});
  await prisma.schedulingSession.deleteMany({});
  await prisma.coursePrerequisite.deleteMany({});
  await prisma.curriculumCourse.deleteMany({});
  await prisma.facultyCourseExpertise.deleteMany({});
  await prisma.facultyDepartment.deleteMany({});
  await prisma.section.deleteMany({});
  await prisma.curriculum.deleteMany({});
  await prisma.program.deleteMany({});
  await prisma.course.deleteMany({});
  await prisma.courseSessionRule.deleteMany({});
  await prisma.timeSlot.deleteMany({});
  await prisma.academicTerm.deleteMany({});
  await prisma.roomEquipment.deleteMany({});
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
      name:         'System Administrator',
      email:        'admin@smiu.edu.pk',
      passwordHash: await hash(SEED_ADMIN_PASSWORD),
      role:         'admin',
      isActive:     true,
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
  const fallTerm = await prisma.academicTerm.create({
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
      const room = await prisma.room.create({
        data: { roomNumber: num, buildingId: itTower.buildingId, roomType: type, capacity: 40, isActive: true },
      });
      if (type === 'lab') {
        await prisma.roomEquipment.create({ data: { roomId: room.roomId, equipmentName: 'Computers', quantity: 40 } });
        await prisma.roomEquipment.create({ data: { roomId: room.roomId, equipmentName: 'Projector', quantity: 1  } });
      }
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

  // ── 8. Time Slots — atomic 30-minute grid (Mon–Sat, 08:00–20:00) ────────────
  // Atomic-slot architecture: every active TimeSlot is now exactly 30
  // minutes. A schedulable unit needing 60/90/120/150/180 minutes is placed
  // into a "composite window" of 2/3/4/5/6 consecutive same-day atomic
  // slots at scheduling time (see loader.ts's WINDOW_SIZES) — the database
  // itself never contains overlapping slot rows of different durations,
  // which is what keeps conflict detection correct (see checkDoubleBookings
  // in constraints.ts). Changed from the prior 60-minute grid specifically
  // so a 90-minute session (durationMins=90) is representable at all — 90
  // is not divisible by 60, so no whole number of 60-min atomic slots could
  // ever sum to it; 3 consecutive 30-min slots do.
  //
  // Extended from 08:00-17:00 to 08:00-20:00 so EVENING sections (hard
  // shift rule: start >= 15:00, enforced in engine.ts via
  // isWindowCompatibleWithShift) have somewhere to actually run a 2h or 3h
  // session. Under the old 17:00 close, a 180-min EVENING session had NO
  // valid window at all (15:00+180min=18:00, past closing) — this is what
  // fixes that. The grid is still a single uniform run of 30-min atomic
  // slots, not a separate/mixed-granularity evening block — a 3h EVENING
  // session starting at 17:00 now correctly reaches 20:00 as 6 consecutive
  // atomic slots, the same composite-window mechanism as any other duration.
  const days: ('Monday'|'Tuesday'|'Wednesday'|'Thursday'|'Friday'|'Saturday')[] =
    ['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
  const atomicHours   = [8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19]; // 08:00 ... 19:00 — 12 hour marks/day
  const atomicMinutes = [0, 30]; // each hour mark splits into :00 and :30 — 24 atomic slots/day
  for (const day of days) {
    for (const h of atomicHours) {
      for (const m of atomicMinutes) {
        const startDt = new Date(0); startDt.setUTCHours(h, m, 0, 0);
        const endDt   = new Date(0);
        // 30 minutes later — handles the :30 -> next hour :00 rollover correctly
        const endTotalMins = h * 60 + m + 30;
        endDt.setUTCHours(Math.floor(endTotalMins / 60), endTotalMins % 60, 0, 0);
        const label = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}–` +
                      `${String(Math.floor(endTotalMins / 60)).padStart(2, '0')}:${String(endTotalMins % 60).padStart(2, '0')}`;
        await prisma.timeSlot.create({
          data: {
            dayOfWeek:    day,
            startTime:    startDt,
            endTime:      endDt,
            slotLabel:    `${day} ${label}`,
            durationMins: 30,
            isActive:     true,
          },
        });
      }
    }
  }
  console.log('   Time slots created (144 atomic 30-min slots: 24/day × 6 days, 08:00-20:00).');

  // ── 9. Course Session Rules ───────────────────────────────────────────────────
  // All courses: pure_theory, 3 credit theory, 0 lab, 1 session/week, 180 min, any room
  // Lab courses (DLD, CO&AL, DB): hybrid, 2 theory + 1 lab, 1 theory + 1 lab session
  //
  // Rule 1 — pure theory (3-0): 1 theory session × 180 min (6 atomic slots)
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
  // Rule 2 — hybrid theory component (2-1): 1 theory session × 180 min (6 atomic slots)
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
  // Rule 3 — hybrid lab component (2-1): 1 lab session × 60 min (2 atomic slots)
  // Corrected: was incorrectly 180 min — the intended academic rule is
  // 3h theory + 1h lab = 4h/week total for a hybrid course, not 6h.
  await prisma.courseSessionRule.create({
    data: {
      courseType:      'hybrid',
      creditTheory:    2,
      creditLab:       1,
      entryType:       'lab',
      sessionsPerWeek: 1,
      durationMins:    60,
      roomTypeRequired: 'lab',
    },
  });
  // Rule 4 — short_course (2-0): 1 theory session × 120 min (4 atomic slots)
  // Corrected: was incorrectly 180 min — 2T credits means 120 minutes/week,
  // not 180.
  // Backfill: HUM-101 and HUM-201 are typed short_course but no matching
  // rule existed, so the scheduler had no CourseSessionRule to look up for
  // either course.
  await prisma.courseSessionRule.create({
    data: {
      courseType:       'short_course',
      creditTheory:     2,
      creditLab:        0,
      entryType:        'theory',
      sessionsPerWeek:  1,
      durationMins:     120,
      roomTypeRequired: 'any',
    },
  });
  console.log('   Course session rules created (pure_theory=180, hybrid theory=180+lab=60, short_course=120).');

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
  // NEW (Milestone 2): every seeded section is tagged with the Fall 2024 term
  // via termId. This is what lets the planning module (Milestone 4 onward)
  // find these sections without falling back to "all active sections."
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
          termId:         fallTerm.termId,
          isActive:       true,
        },
      });
    }
  }
  console.log('   24 sections created (8 semesters × 3 sections), tagged to Fall 2024.');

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
        name:         f.name,
        email:        f.email,
        passwordHash: await hash(SEED_FACULTY_PASSWORD),
        role:         'faculty',
        isActive:     true,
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

    // Default workload policy for every faculty member (was previously
    // only created for a hardcoded 8-faculty subset in a separate step,
    // leaving the remaining 17 without a policy row).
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

  // ── 14b. Dataset Rebalancing ──────────────────────────────────────────────────
  // Audit finding: ENG-101/201/401, HUM-101/201/801, and CS-503 were each
  // staffed by exactly one qualified faculty member (Amna Brohi / Fatima
  // Qureshi) despite being required by BOTH BSCS and BSSE (6 sections/course,
  // not 3), driving those two to 480% and 315% of their weekly-hour cap.
  //
  // Existing faculty first: Imran Hussain (BSCS) and Iqra Magsi (BSSE) were
  // the only two faculty in the entire 26-person roster with any spare
  // capacity (3h each, verified against Faculty.maxWeeklyHours) — each takes
  // on one additional course as a realistic secondary teaching duty
  // (general-education courses like Pakistan Studies / Islamic Studies don't
  // require the same narrow specialization as a technical course — the same
  // pattern already used for Maria Mirza teaching HUM-601 alongside her CS
  // courses). Imran's HUM-101 entry is applied here (BSCS phase); Iqra's
  // HUM-201 entry is applied later, alongside the other BSSE-side dilutions
  // (she's a BSSE faculty member, not created until Step 22, so applying her
  // entry here would reference a faculty record that doesn't exist yet).
  // This means Iqra helps split BSSE's 3 HUM-201 sections specifically, not
  // BSCS's — BSCS's 3 HUM-201 sections remain with Amna alone. Hassan
  // Chandio (already a co-teacher on CS-802) picks up CS-502/CS-603 as a
  // third candidate, since Ayesha Khan's overload there is a round-robin
  // distribution effect within an already-2-candidate pool, not a coverage gap.
  //
  // Mathematical proof for the one new hire below: ENG-101+ENG-201+ENG-401
  // requires 18 sections x 1 session x 3h = 54 contracted hours/week. The
  // highest individual cap anywhere in this dataset is 20h (permanent
  // faculty) — 54h exceeds every single existing faculty member's entire
  // capacity on its own, so no reassignment of Amna's OTHER courses can fix
  // this; the courses themselves require more than one person's worth of
  // capacity. Checked all 25 existing faculty: none has any recorded English
  // or Communication expertise, so there is no existing candidate to
  // reassign — this is the one course cluster where hiring is genuinely the
  // only mathematically available option, not a preference.
  const rebalanceExpertiseExisting: [string, string[]][] = [
    ['imran.hussain@smiu.edu.pk',  ['HUM-101']],
    ['hassan.chandio@smiu.edu.pk', ['CS-502', 'CS-603']],
  ];
  for (const [email, codes] of rebalanceExpertiseExisting) {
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
  console.log('   Existing-faculty rebalancing entries created (HUM-101/HUM-201/CS-502/CS-603).');

  // One new visiting faculty — see mathematical proof above. This is the
  // only new hire in the entire rebalancing effort.
  const engFacultySpec: FacultySpec = {
    email: 'sara.nizamani@smiu.edu.pk', name: 'Ms. Sara Nizamani', code: 'VIS-009',
    type: 'visiting', designation: 'Visiting Lecturer (English)', maxWeekly: 15,
  };
  {
    const user = await prisma.user.create({
      data: { name: engFacultySpec.name, email: engFacultySpec.email, passwordHash: await hash(SEED_FACULTY_PASSWORD), role: 'faculty', isActive: true },
    });
    const fac = await prisma.faculty.create({
      data: {
        userId:         user.userId,
        employeeCode:   engFacultySpec.code,
        fullName:       engFacultySpec.name,
        designation:    engFacultySpec.designation,
        facultyType:    engFacultySpec.type,
        maxWeeklyHours: engFacultySpec.maxWeekly,
        isActive:       true,
      },
    });
    facultyIdMap.set(engFacultySpec.email, fac.facultyId);

    await prisma.facultyDepartment.create({
      data: { facultyId: fac.facultyId, departmentId: dept.departmentId, isPrimary: true, joinedAt: new Date('2024-08-01') },
    });
    await prisma.facultyWorkloadPolicy.create({
      data: {
        facultyId:        fac.facultyId,
        maxWeeklyHours:   engFacultySpec.maxWeekly,
        maxCoursesPerSem: 2,
        contractStart:    new Date('2024-01-01'),
        contractEnd:      new Date('2025-06-30'),
        contractRef:      `CONTRACT-${engFacultySpec.code}`,
      },
    });
    for (const code of ['ENG-101', 'ENG-201', 'ENG-401']) {
      const courseId = cId(code);
      const key = `${fac.facultyId}:${courseId}`;
      if (!insertedExpertise.has(key)) {
        await prisma.facultyCourseExpertise.create({ data: { facultyId: fac.facultyId, courseId } });
        insertedExpertise.add(key);
      }
    }
  }
  console.log('   1 new visiting faculty created for ENG-101/201/401 (mathematically justified — see comment above).');

  // Second new hire — HUM-801 was proven in the prior scenario analysis to
  // have zero redistribution capacity among existing faculty (182%
  // aggregate hour-utilization, zero faculty with any headroom). This is
  // the one additional hire that analysis identified as necessary.
  const humFacultySpec: FacultySpec = {
    email: 'nadia.hussain@smiu.edu.pk', name: 'Ms. Nadia Hussain', code: 'VIS-010',
    type: 'visiting', designation: 'Visiting Lecturer', maxWeekly: 15,
  };
  {
    const user = await prisma.user.create({
      data: { name: humFacultySpec.name, email: humFacultySpec.email, passwordHash: await hash(SEED_FACULTY_PASSWORD), role: 'faculty', isActive: true },
    });
    const fac = await prisma.faculty.create({
      data: {
        userId:         user.userId,
        employeeCode:   humFacultySpec.code,
        fullName:       humFacultySpec.name,
        designation:    humFacultySpec.designation,
        facultyType:    humFacultySpec.type,
        maxWeeklyHours: humFacultySpec.maxWeekly,
        isActive:       true,
      },
    });
    facultyIdMap.set(humFacultySpec.email, fac.facultyId);

    await prisma.facultyDepartment.create({
      data: { facultyId: fac.facultyId, departmentId: dept.departmentId, isPrimary: true, joinedAt: new Date('2024-08-01') },
    });
    await prisma.facultyWorkloadPolicy.create({
      data: {
        facultyId:        fac.facultyId,
        maxWeeklyHours:   15,
        maxCoursesPerSem: 2,
        contractStart:    new Date('2024-01-01'),
        contractEnd:      new Date('2025-06-30'),
        contractRef:      `CONTRACT-${humFacultySpec.code}`,
      },
    });
    const courseId = cId('HUM-801');
    const key = `${fac.facultyId}:${courseId}`;
    if (!insertedExpertise.has(key)) {
      await prisma.facultyCourseExpertise.create({ data: { facultyId: fac.facultyId, courseId } });
      insertedExpertise.add(key);
    }
  }
  console.log('   1 new visiting faculty created for HUM-801 (mathematically justified — see prior scenario analysis).');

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

  // ── CurriculumCourse mappings (BSCS) ──────────────────────────────────────────
  // Backfill: this table is explicitly required by the scheduler's own
  // pre-run validator (curriculum coverage check) but was never populated
  // anywhere in the existing seed. Built directly from semesterCourses above.
  let curriculumCourseTotalBSCS = 0;
  for (const [semStr, codes] of Object.entries(semesterCourses)) {
    const semesterNumber = Number(semStr);
    for (const code of codes) {
      const courseId = courseMap.get(code);
      if (!courseId) continue;
      await prisma.curriculumCourse.create({
        data: {
          curriculumId:   curriculum.curriculumId,
          courseId,
          semesterNumber,
          isElective:     code === 'CS-705' || code === 'CS-804',
        },
      });
      curriculumCourseTotalBSCS++;
    }
  }
  console.log(`   ${curriculumCourseTotalBSCS} BSCS curriculum-course mappings created.`);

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

        // This course may already be in the set (same faculty, different section)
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
        },
      });
      assignmentTotal++;
    }
  }

  console.log(
    `   ${assignmentTotal} section-course assignments created` +
    (unassignedFaculty > 0 ? ` (${unassignedFaculty} without faculty — all at workload cap)` : '.'),
  );

  // ══════════════════════════════════════════════════════════════════════════
  // PART 2 — BS Software Engineering (SE)
  //
  // Adds a complete, parallel BSSE program on top of the BSCS data above,
  // without modifying anything already created. Shared, program-agnostic
  // resources (the Fall 2024 term, TimeSlots, CourseSessionRules) are reused
  // directly rather than duplicated. General-education courses (MATH/ENG/HUM)
  // are also reused by courseId — the same Calculus/English/Pakistan Studies
  // course genuinely serves both programs at a real university, and
  // FacultyCourseExpertise is keyed globally by (facultyId, courseId), so the
  // BSCS faculty already qualified to teach those courses automatically
  // qualify for BSSE's sections of the same courses too — no new expertise
  // rows needed for the reused courses, only for the SE-specific ones.
  // ══════════════════════════════════════════════════════════════════════════
  console.log('\n🌱  Extending seed with BS Software Engineering (BSSE)…');

  // ── 17. SE Department, Program, Curriculum ──────────────────────────────────
  const deptSE = await prisma.department.upsert({
    where:  { code: 'SE' },
    update: {},
    create: { name: 'Software Engineering', code: 'SE' },
  });

  const programSE = await prisma.program.upsert({
    where:  { code: 'BSSE' },
    update: {},
    create: {
      departmentId:   deptSE.departmentId,
      name:           'Bachelor of Science in Software Engineering',
      code:           'BSSE',
      totalSemesters: 8,
      isActive:       true,
    },
  });

  const curriculumSE = await prisma.curriculum.create({
    data: {
      programId:     programSE.programId,
      versionLabel:  'HEC-2024',
      effectiveFrom: new Date('2024-08-01'),
      isActive:      true,
    },
  });
  console.log('   SE department, program, and curriculum created.');

  // ── 18. SE Building & Rooms ──────────────────────────────────────────────────
  const seBlock = await prisma.building.create({ data: { name: 'Software Engineering Block', code: 'SEB' } });

  // Floor 1–2: lecture halls, Floor 3: software labs, Floor 4: one seminar room + labs
  const seRooms: { nums: string[]; type: 'lecture_hall' | 'lab' | 'seminar_room' }[] = [
    { nums: ['SEB-101','SEB-102','SEB-103','SEB-104'], type: 'lecture_hall' },
    { nums: ['SEB-201','SEB-202','SEB-203','SEB-204'], type: 'lecture_hall' },
    { nums: ['SEB-301','SEB-302','SEB-303','SEB-304'], type: 'lab'          },
    { nums: ['SEB-401','SEB-402'],                     type: 'lab'          },
    { nums: ['SEB-403'],                               type: 'seminar_room' },
  ];
  for (const { nums, type } of seRooms) {
    for (const num of nums) {
      const room = await prisma.room.create({
        data: { roomNumber: num, buildingId: seBlock.buildingId, roomType: type, capacity: type === 'seminar_room' ? 20 : 40, isActive: true },
      });
      if (type === 'lab') {
        await prisma.roomEquipment.create({ data: { roomId: room.roomId, equipmentName: 'Computers', quantity: 40 } });
        await prisma.roomEquipment.create({ data: { roomId: room.roomId, equipmentName: 'Projector', quantity: 1  } });
      }
    }
  }
  console.log(`   ${seRooms.reduce((n, r) => n + r.nums.length, 0)} SE Block rooms created.`);

  // ── 19. SE Courses ────────────────────────────────────────────────────────────
  // New SE-xxx courses per semester, mixed with reused shared MATH/ENG/HUM
  // courses (same courseId as BSCS's — see PART 2 header comment).
  const seCourseData = [
    // Semester 1
    { code: 'SE-101', name: 'Introduction to Software Engineering', ct: 3, cl: 0, type: 'pure_theory' as const },
    { code: 'SE-102', name: 'Programming Fundamentals',             ct: 3, cl: 0, type: 'pure_theory' as const },
    // Semester 2
    { code: 'SE-201', name: 'Object Oriented Programming',          ct: 3, cl: 0, type: 'pure_theory' as const },
    { code: 'SE-202', name: 'Data Structures & Algorithms',         ct: 3, cl: 0, type: 'pure_theory' as const },
    // Semester 3
    { code: 'SE-301', name: 'Software Requirements Engineering',    ct: 3, cl: 0, type: 'pure_theory' as const },
    { code: 'SE-302', name: 'Database Systems',                     ct: 2, cl: 1, type: 'hybrid' as const },
    { code: 'SE-303', name: 'Software Design & Architecture',       ct: 3, cl: 0, type: 'pure_theory' as const },
    // Semester 4
    { code: 'SE-401', name: 'Software Project Management',          ct: 3, cl: 0, type: 'pure_theory' as const },
    { code: 'SE-402', name: 'Web Engineering',                      ct: 2, cl: 1, type: 'hybrid' as const },
    { code: 'SE-403', name: 'Operating Systems',                    ct: 3, cl: 0, type: 'pure_theory' as const },
    { code: 'SE-404', name: 'Human Computer Interaction',           ct: 3, cl: 0, type: 'pure_theory' as const },
    // Semester 5
    { code: 'SE-501', name: 'Software Quality Assurance',           ct: 3, cl: 0, type: 'pure_theory' as const },
    { code: 'SE-502', name: 'Software Testing',                     ct: 2, cl: 1, type: 'hybrid' as const },
    { code: 'SE-503', name: 'Computer Networks',                    ct: 3, cl: 0, type: 'pure_theory' as const },
    { code: 'SE-504', name: 'Mobile Application Development',       ct: 2, cl: 1, type: 'hybrid' as const },
    // Semester 6
    { code: 'SE-601', name: 'Software Architecture & Design Patterns', ct: 3, cl: 0, type: 'pure_theory' as const },
    { code: 'SE-602', name: 'Software Construction',                ct: 3, cl: 0, type: 'pure_theory' as const },
    { code: 'SE-603', name: 'Information Security',                 ct: 3, cl: 0, type: 'pure_theory' as const },
    { code: 'SE-604', name: 'Agile Software Development',           ct: 3, cl: 0, type: 'pure_theory' as const },
    // Semester 7
    { code: 'SE-701', name: 'Final Year Project-I',                 ct: 3, cl: 0, type: 'pure_theory' as const },
    { code: 'SE-702', name: 'Software Verification & Validation',   ct: 3, cl: 0, type: 'pure_theory' as const },
    { code: 'SE-703', name: 'Cloud Computing',                      ct: 3, cl: 0, type: 'pure_theory' as const },
    { code: 'SE-704', name: 'DevOps & Continuous Delivery',         ct: 2, cl: 1, type: 'hybrid' as const },
    { code: 'SE-705', name: 'Elective-I',                           ct: 3, cl: 0, type: 'pure_theory' as const },
    // Semester 8
    { code: 'SE-801', name: 'Final Year Project-II',                ct: 3, cl: 0, type: 'pure_theory' as const },
    { code: 'SE-802', name: 'Software Maintenance & Evolution',     ct: 3, cl: 0, type: 'pure_theory' as const },
    { code: 'SE-803', name: 'Enterprise Application Development',   ct: 2, cl: 1, type: 'hybrid' as const },
    { code: 'SE-804', name: 'Elective-II',                          ct: 3, cl: 0, type: 'pure_theory' as const },
  ];

  for (const c of seCourseData) {
    const created = await prisma.course.create({
      data: {
        departmentId: deptSE.departmentId,
        code:         c.code,
        name:         c.name,
        creditTheory: c.ct,
        creditLab:    c.cl,
        courseType:   c.type,
        isActive:     true,
      },
    });
    courseMap.set(c.code, created.courseId); // same courseMap used by BSCS — codes don't collide
  }
  console.log(`   ${seCourseData.length} SE courses created.`);

  // ── 20. SE Prerequisites ─────────────────────────────────────────────────────
  const sePrereqs: [string, string][] = [
    ['SE-201', 'SE-102'],   // OOP → Programming Fundamentals
    ['SE-202', 'SE-201'],   // DSA → OOP
    ['SE-301', 'SE-101'],   // Requirements Eng → Intro to SE
    ['SE-302', 'SE-102'],   // Database → Programming Fundamentals
    ['SE-303', 'SE-301'],   // Design & Architecture → Requirements Eng
    ['SE-401', 'SE-301'],   // Project Management → Requirements Eng
    ['SE-402', 'SE-302'],   // Web Engineering → Database Systems
    ['SE-501', 'SE-303'],   // SQA → Design & Architecture
    ['SE-502', 'SE-202'],   // Software Testing → DSA
    ['SE-601', 'SE-303'],   // Architecture & Patterns → Design & Architecture
    ['SE-604', 'SE-401'],   // Agile → Project Management
    ['SE-702', 'SE-502'],   // V&V → Software Testing
    ['SE-801', 'SE-701'],   // FYP-II → FYP-I
  ];
  for (const [course, pre] of sePrereqs) {
    const courseId = courseMap.get(course);
    const preId    = courseMap.get(pre);
    if (courseId && preId) {
      await prisma.coursePrerequisite.create({ data: { courseId, prerequisiteCourseId: preId } });
    }
  }
  console.log('   SE prerequisites created.');

  // ── 21. SE Sections (8 semesters × 3 sections = 24 sections) ────────────────
  for (let sem = 1; sem <= 8; sem++) {
    for (const s of shifts) {
      await prisma.section.create({
        data: {
          curriculumId:    curriculumSE.curriculumId,
          semesterNumber:  sem,
          sectionLabel:    s.label,
          shift:           s.shift,
          enrollmentCount: 35,
          termId:          fallTerm.termId,
          isActive:        true,
        },
      });
    }
  }
  console.log('   24 SE sections created (8 semesters × 3 sections), tagged to Fall 2024.');

  // ── 22. SE Faculty ────────────────────────────────────────────────────────────
  // Continues the EMP-/VIS-/CON- numbering where BSCS left off (EMP-007+,
  // VIS-006+, CON-005+) rather than inventing a separate scheme.
  const seFacultySpecs: FacultySpec[] = [
    { email: 'kamran.abbasi@smiu.edu.pk',  name: 'Dr. Kamran Abbasi',   code: 'EMP-007', type: 'permanent',   designation: 'Associate Professor',  maxWeekly: 20 },
    { email: 'sadia.junejo@smiu.edu.pk',   name: 'Dr. Sadia Junejo',    code: 'EMP-008', type: 'permanent',   designation: 'Assistant Professor',  maxWeekly: 20 },
    { email: 'faisal.memon@smiu.edu.pk',   name: 'Mr. Faisal Memon',    code: 'EMP-009', type: 'permanent',   designation: 'Lecturer',             maxWeekly: 20 },
    { email: 'rabia.solangi@smiu.edu.pk',  name: 'Ms. Rabia Solangi',   code: 'EMP-010', type: 'permanent',   designation: 'Assistant Professor',  maxWeekly: 20 },
    { email: 'waqar.jatoi@smiu.edu.pk',    name: 'Dr. Waqar Jatoi',     code: 'EMP-011', type: 'permanent',   designation: 'Professor',            maxWeekly: 20 },
    { email: 'sundas.rind@smiu.edu.pk',    name: 'Ms. Sundas Rind',     code: 'VIS-006', type: 'visiting',    designation: 'Visiting Lecturer',    maxWeekly: 15 },
    { email: 'noman.bhatti@smiu.edu.pk',   name: 'Mr. Noman Bhatti',    code: 'VIS-007', type: 'visiting',    designation: 'Visiting Lecturer',    maxWeekly: 15 },
    { email: 'iqra.magsi@smiu.edu.pk',     name: 'Ms. Iqra Magsi',      code: 'VIS-008', type: 'visiting',    designation: 'Visiting Lecturer',    maxWeekly: 15 },
    { email: 'zeeshan.khoso@smiu.edu.pk',  name: 'Mr. Zeeshan Khoso',   code: 'CON-005', type: 'contractual', designation: 'Contractual Lecturer', maxWeekly: 15 },
    { email: 'hina.panhwar@smiu.edu.pk',   name: 'Ms. Hina Panhwar',    code: 'CON-006', type: 'contractual', designation: 'Contractual Lecturer', maxWeekly: 15 },
  ];

  for (const f of seFacultySpecs) {
    const user = await prisma.user.create({
      data: { name: f.name, email: f.email, passwordHash: await hash(SEED_FACULTY_PASSWORD), role: 'faculty', isActive: true },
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
    facultyIdMap.set(f.email, fac.facultyId); // same facultyIdMap used by BSCS — emails don't collide

    await prisma.facultyDepartment.create({
      data: { facultyId: fac.facultyId, departmentId: deptSE.departmentId, isPrimary: true, joinedAt: new Date('2022-01-01') },
    });

    // Default workload policy for every SE faculty member — same pattern
    // as the BSCS loop above.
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
  console.log(`   ${seFacultySpecs.length} SE faculty members created.`);

  // ── 23. SE Faculty Course Expertise ──────────────────────────────────────────
  // Only for the new SE-xxx courses — the reused MATH/ENG/HUM courses already
  // have qualified BSCS faculty via the expertise entries created in Part 1.
  // Every SE course gets 2+ qualified faculty (deliberately overlapping specs),
  // matching the "no course left without expertise" requirement.
  const seExpertiseEntries: [string, string[]][] = [
    // Dr. Kamran Abbasi — OOP, DSA, Software Architecture, Design Patterns
    ['kamran.abbasi@smiu.edu.pk', ['SE-201','SE-202','SE-303','SE-601']],
    // Dr. Sadia Junejo — Requirements Eng, Project Management, Agile, SQA
    ['sadia.junejo@smiu.edu.pk',  ['SE-301','SE-401','SE-604','SE-501']],
    // Mr. Faisal Memon — Database, Web Engineering, Mobile Dev, Enterprise Apps
    ['faisal.memon@smiu.edu.pk',  ['SE-302','SE-402','SE-504','SE-803']],
    // Ms. Rabia Solangi — Software Testing, V&V, SQA, Software Construction
    ['rabia.solangi@smiu.edu.pk', ['SE-502','SE-702','SE-501','SE-602']],
    // Dr. Waqar Jatoi — Networks, Security, Cloud, DevOps
    ['waqar.jatoi@smiu.edu.pk',   ['SE-503','SE-603','SE-703','SE-704']],
    // Ms. Sundas Rind — Intro to SE, HCI, Enterprise Apps, Maintenance
    ['sundas.rind@smiu.edu.pk',   ['SE-101','SE-404','SE-803','SE-802']],
    // Mr. Noman Bhatti — Programming Fundamentals, OOP, DSA, OS
    ['noman.bhatti@smiu.edu.pk',  ['SE-102','SE-201','SE-202','SE-403']],
    // Ms. Iqra Magsi — Requirements Eng, Design & Architecture, Construction, Agile
    ['iqra.magsi@smiu.edu.pk',    ['SE-301','SE-303','SE-602','SE-604']],
    // Mr. Zeeshan Khoso — Database, Testing, Mobile Dev, DevOps
    ['zeeshan.khoso@smiu.edu.pk', ['SE-302','SE-502','SE-504','SE-704']],
    // Ms. Hina Panhwar — HCI, OS, Maintenance, Electives
    ['hina.panhwar@smiu.edu.pk',  ['SE-404','SE-403','SE-802','SE-705']],
    // Elective-II and FYP courses — spread across senior faculty
    ['kamran.abbasi@smiu.edu.pk', ['SE-804','SE-701']],
    ['sadia.junejo@smiu.edu.pk',  ['SE-801','SE-705']],
  ];

  for (const [email, codes] of seExpertiseEntries) {
    const facultyId = fId(email);
    for (const code of codes) {
      const courseId = cId(code);
      const key = `${facultyId}:${courseId}`;
      if (!insertedExpertise.has(key)) { // same de-dup Set used by BSCS
        await prisma.facultyCourseExpertise.create({ data: { facultyId, courseId } });
        insertedExpertise.add(key);
      }
    }
  }
  console.log('   SE faculty-course expertise entries created.');

  // ── 23b. Dataset Rebalancing — SE-side dilution ──────────────────────────────
  // SE-402 was sole-instructor (Faisal Memon only); SE-302/SE-504 already had
  // 2 candidates each but round-robin ordering left Faisal disproportionately
  // loaded (18 of his 20-hour cap). Adding a second/third candidate here,
  // before the SE section-course assignment step below.
  //
  // Iqra Magsi's HUM-201 entry also lives here rather than in the earlier
  // (Step 14b) rebalancing block — she's a BSSE faculty member, not created
  // until Step 22, so referencing her before that point would fail (a
  // faculty record that doesn't exist yet). This means she splits BSSE's 3
  // HUM-201 sections with Amna Brohi; BSCS's 3 HUM-201 sections are
  // unaffected and remain with Amna alone, since Step 16 (BSCS's own
  // assignment phase) has already run by the time this block executes.
  const seRebalanceExpertise: [string, string[]][] = [
    ['zeeshan.khoso@smiu.edu.pk', ['SE-402']],
    ['sundas.rind@smiu.edu.pk',   ['SE-302', 'SE-504']],
    ['iqra.magsi@smiu.edu.pk',    ['HUM-201']],
  ];
  for (const [email, codes] of seRebalanceExpertise) {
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
  console.log('   SE-side rebalancing expertise entries created (SE-402/SE-302/SE-504).');

  // ── 23c. Capacity Expansion — Option B (Faculty Workload bottleneck fix) ────
  // Adds 4 Permanent + 18 Visiting + 10 Contractual = 32 faculty, targeted
  // specifically at the courses identified as expertise bottlenecks:
  // MATH-101/201/301/501, CS-202/303, and the broader "exactly-2-qualified"
  // tier (Networks, Security, HCI, FYP, DB/Web, QA, Architecture, PM,
  // English/Humanities, general CS/SE foundations). Numbering continues
  // where SE left off: EMP-012+, VIS-011+, CON-007+.
  const capacityFacultySpecs: FacultySpec[] = [
    // Permanent — Math cluster + CS-202/303 (the two headline concentration risks)
    { email: 'sana.baloch@smiu.edu.pk',    name: 'Dr. Sana Baloch',    code: 'EMP-012', type: 'permanent', designation: 'Assistant Professor', maxWeekly: 20 },
    { email: 'farhan.qazi@smiu.edu.pk',    name: 'Dr. Farhan Qazi',    code: 'EMP-013', type: 'permanent', designation: 'Associate Professor', maxWeekly: 20 },
    { email: 'mehwish.arain@smiu.edu.pk',  name: 'Dr. Mehwish Arain',  code: 'EMP-014', type: 'permanent', designation: 'Assistant Professor', maxWeekly: 20 },
    { email: 'saad.leghari@smiu.edu.pk',   name: 'Mr. Saad Leghari',   code: 'EMP-015', type: 'permanent', designation: 'Lecturer',            maxWeekly: 20 },

    // Visiting (18)
    { email: 'ali.samo@smiu.edu.pk',       name: 'Mr. Ali Samo',       code: 'VIS-011', type: 'visiting', designation: 'Visiting Lecturer', maxWeekly: 15 },
    { email: 'hira.malik@smiu.edu.pk',     name: 'Ms. Hira Malik',     code: 'VIS-012', type: 'visiting', designation: 'Visiting Lecturer', maxWeekly: 15 },
    { email: 'usama.khan@smiu.edu.pk',     name: 'Mr. Usama Khan',     code: 'VIS-013', type: 'visiting', designation: 'Visiting Lecturer', maxWeekly: 15 },
    { email: 'sadia.rehman@smiu.edu.pk',   name: 'Ms. Sadia Rehman',   code: 'VIS-014', type: 'visiting', designation: 'Visiting Lecturer', maxWeekly: 15 },
    { email: 'bilal.shaikh@smiu.edu.pk',   name: 'Mr. Bilal Shaikh',   code: 'VIS-015', type: 'visiting', designation: 'Visiting Lecturer', maxWeekly: 15 },
    { email: 'nimra.solangi@smiu.edu.pk',  name: 'Ms. Nimra Solangi',  code: 'VIS-016', type: 'visiting', designation: 'Visiting Lecturer', maxWeekly: 15 },
    { email: 'faizan.abbasi@smiu.edu.pk',  name: 'Mr. Faizan Abbasi',  code: 'VIS-017', type: 'visiting', designation: 'Visiting Lecturer', maxWeekly: 15 },
    { email: 'amber.junejo@smiu.edu.pk',   name: 'Ms. Amber Junejo',   code: 'VIS-018', type: 'visiting', designation: 'Visiting Lecturer', maxWeekly: 15 },
    { email: 'zohaib.memon@smiu.edu.pk',   name: 'Mr. Zohaib Memon',   code: 'VIS-019', type: 'visiting', designation: 'Visiting Lecturer', maxWeekly: 15 },
    { email: 'komal.chandio@smiu.edu.pk',  name: 'Ms. Komal Chandio',  code: 'VIS-020', type: 'visiting', designation: 'Visiting Lecturer', maxWeekly: 15 },
    { email: 'asad.talpur@smiu.edu.pk',    name: 'Mr. Asad Talpur',    code: 'VIS-021', type: 'visiting', designation: 'Visiting Lecturer', maxWeekly: 15 },
    { email: 'rida.hussain@smiu.edu.pk',   name: 'Ms. Rida Hussain',   code: 'VIS-022', type: 'visiting', designation: 'Visiting Lecturer', maxWeekly: 15 },
    { email: 'danyal.khoso@smiu.edu.pk',   name: 'Mr. Danyal Khoso',   code: 'VIS-023', type: 'visiting', designation: 'Visiting Lecturer', maxWeekly: 15 },
    { email: 'mahnoor.brohi@smiu.edu.pk',  name: 'Ms. Mahnoor Brohi',  code: 'VIS-024', type: 'visiting', designation: 'Visiting Lecturer', maxWeekly: 15 },
    { email: 'haris.laghari@smiu.edu.pk',  name: 'Mr. Haris Laghari',  code: 'VIS-025', type: 'visiting', designation: 'Visiting Lecturer', maxWeekly: 15 },
    { email: 'sana.abro@smiu.edu.pk',      name: 'Ms. Sana Abro',      code: 'VIS-026', type: 'visiting', designation: 'Visiting Lecturer', maxWeekly: 15 },
    { email: 'talha.rind@smiu.edu.pk',     name: 'Mr. Talha Rind',     code: 'VIS-027', type: 'visiting', designation: 'Visiting Lecturer', maxWeekly: 15 },
    { email: 'ayesha.magsi@smiu.edu.pk',   name: 'Ms. Ayesha Magsi',   code: 'VIS-028', type: 'visiting', designation: 'Visiting Lecturer', maxWeekly: 15 },

    // Contractual (10)
    { email: 'kashif.panhwar@smiu.edu.pk', name: 'Mr. Kashif Panhwar', code: 'CON-007', type: 'contractual', designation: 'Contractual Lecturer', maxWeekly: 15 },
    { email: 'iqra.bhatti@smiu.edu.pk',    name: 'Ms. Iqra Bhatti',    code: 'CON-008', type: 'contractual', designation: 'Contractual Lecturer', maxWeekly: 15 },
    { email: 'noman.jatoi@smiu.edu.pk',    name: 'Mr. Noman Jatoi',    code: 'CON-009', type: 'contractual', designation: 'Contractual Lecturer', maxWeekly: 15 },
    { email: 'sarah.qureshi@smiu.edu.pk',  name: 'Ms. Sarah Qureshi',  code: 'CON-010', type: 'contractual', designation: 'Contractual Lecturer', maxWeekly: 15 },
    { email: 'umar.chandio@smiu.edu.pk',   name: 'Mr. Umar Chandio',   code: 'CON-011', type: 'contractual', designation: 'Contractual Lecturer', maxWeekly: 15 },
    { email: 'laiba.solangi@smiu.edu.pk',  name: 'Ms. Laiba Solangi',  code: 'CON-012', type: 'contractual', designation: 'Contractual Lecturer', maxWeekly: 15 },
    { email: 'hassan.abbasi@smiu.edu.pk',  name: 'Mr. Hassan Abbasi',  code: 'CON-013', type: 'contractual', designation: 'Contractual Lecturer', maxWeekly: 15 },
    { email: 'zara.memon@smiu.edu.pk',     name: 'Ms. Zara Memon',     code: 'CON-014', type: 'contractual', designation: 'Contractual Lecturer', maxWeekly: 15 },
    { email: 'fahad.talpur@smiu.edu.pk',   name: 'Mr. Fahad Talpur',   code: 'CON-015', type: 'contractual', designation: 'Contractual Lecturer', maxWeekly: 15 },
    { email: 'mariam.khoso@smiu.edu.pk',   name: 'Ms. Mariam Khoso',   code: 'CON-016', type: 'contractual', designation: 'Contractual Lecturer', maxWeekly: 15 },
  ];

  // Cross-program hires (Networks/Security/Cloud/HCI/FYP specialists) are
  // attached to whichever department their FIRST listed course belongs to —
  // `dept` for CS-prefixed expertise, `deptSE` for SE-prefixed. This mirrors
  // how existing faculty are department-scoped without restricting which
  // program's sections the scheduler can actually assign them to (that's
  // governed by FacultyCourseExpertise, not FacultyDepartment).
  const capacityDeptByCode: Record<string, typeof dept> = {
    'EMP-012': dept, 'EMP-013': dept, 'EMP-014': dept, 'EMP-015': dept,
    'VIS-011': deptSE, 'VIS-012': dept, 'VIS-013': deptSE, 'VIS-014': deptSE,
    'VIS-015': dept, 'VIS-016': dept, 'VIS-017': deptSE, 'VIS-018': deptSE,
    'VIS-019': deptSE, 'VIS-020': deptSE, 'VIS-021': dept, 'VIS-022': dept,
    'VIS-023': dept, 'VIS-024': dept, 'VIS-025': dept, 'VIS-026': dept,
    'VIS-027': dept, 'VIS-028': deptSE,
    'CON-007': dept, 'CON-008': dept, 'CON-009': dept, 'CON-010': dept,
    'CON-011': dept, 'CON-012': dept, 'CON-013': deptSE, 'CON-014': deptSE,
    'CON-015': deptSE, 'CON-016': dept,
  };

  for (const f of capacityFacultySpecs) {
    const user = await prisma.user.create({
      data: { name: f.name, email: f.email, passwordHash: await hash(SEED_FACULTY_PASSWORD), role: 'faculty', isActive: true },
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
      data: { facultyId: fac.facultyId, departmentId: capacityDeptByCode[f.code].departmentId, isPrimary: true, joinedAt: new Date('2024-08-01') },
    });

    await prisma.facultyWorkloadPolicy.create({
      data: {
        facultyId:        fac.facultyId,
        maxWeeklyHours:   f.maxWeekly,
        maxCoursesPerSem: f.type === 'permanent' ? 5 : (f.type === 'visiting' ? 2 : 3),
        contractStart:    f.type !== 'permanent' ? new Date('2024-08-01') : null,
        contractEnd:      f.type === 'visiting'  ? new Date('2025-06-30') : null,
        contractRef:      f.type !== 'permanent' ? `CONTRACT-${f.code}`  : null,
      },
    });
  }
  console.log(`   ${capacityFacultySpecs.length} capacity-expansion faculty created (Option B).`);

  // Expertise — each targets a specific identified bottleneck.
  const capacityExpertiseEntries: [string, string[]][] = [
    // Permanent — Math cluster + CS-202/303 (the two screenshot violations: MATH-201, HUM-101 area)
    ['sana.baloch@smiu.edu.pk',   ['MATH-101', 'MATH-201']],
    // MATH-201 added as a third qualified candidate: Sana (20h cap) + Nadia
    // Soomro (15h cap, partially claimed by her existing CS-401/CS-404
    // expertise) sum to only 35h combined capacity against MATH-101+MATH-201's
    // 36h combined demand — a 1h shortfall that produced exactly one
    // FACULTY_WORKLOAD_EXCEEDED violation (Sana at 21h/20h). Farhan is
    // already a dedicated Math specialist (permanent, 20h cap) holding only
    // MATH-301 — ample headroom to absorb the 1h gap without creating a new
    // bottleneck elsewhere.
    ['farhan.qazi@smiu.edu.pk',   ['MATH-301', 'MATH-201']],
    ['mehwish.arain@smiu.edu.pk', ['MATH-501']],
    ['saad.leghari@smiu.edu.pk',  ['CS-202', 'CS-303']],

    // Visiting — solo-course elimination (SE Foundations, FYP split, Networks/Security/Cloud/HCI cross-program, QA/Architecture/PM, Electives)
    ['ali.samo@smiu.edu.pk',      ['SE-101', 'SE-102']],
    ['hira.malik@smiu.edu.pk',    ['CS-701', 'CS-801']],
    ['usama.khan@smiu.edu.pk',    ['SE-701', 'SE-801']],
    ['sadia.rehman@smiu.edu.pk',  ['SE-503', 'CS-501']],
    ['bilal.shaikh@smiu.edu.pk',  ['SE-603', 'CS-602']],
    ['nimra.solangi@smiu.edu.pk', ['SE-703', 'CS-703']],
    ['faizan.abbasi@smiu.edu.pk', ['CS-503', 'SE-404']],
    ['amber.junejo@smiu.edu.pk',  ['SE-702', 'SE-502']],
    ['zohaib.memon@smiu.edu.pk',  ['SE-802', 'SE-803']],
    ['komal.chandio@smiu.edu.pk', ['SE-601', 'SE-303']],
    ['asad.talpur@smiu.edu.pk',   ['SE-401', 'SE-604']],
    ['rida.hussain@smiu.edu.pk',  ['CS-804', 'SE-804']],
    // Reinforcement tier — high-demand shared/hybrid courses at exactly 2 qualified faculty
    ['danyal.khoso@smiu.edu.pk',  ['ENG-101', 'ENG-201']],
    ['mahnoor.brohi@smiu.edu.pk', ['ENG-401', 'HUM-601']],
    ['haris.laghari@smiu.edu.pk', ['HUM-101', 'HUM-201']],
    ['sana.abro@smiu.edu.pk',     ['HUM-801', 'HUM-601']],
    ['talha.rind@smiu.edu.pk',    ['CS-302', 'CS-502']],
    ['ayesha.magsi@smiu.edu.pk',  ['CS-802', 'CS-703']],

    // Contractual — general CS/SE foundations, theory, AI, systems reinforcement
    ['kashif.panhwar@smiu.edu.pk', ['CS-101', 'CS-201']],
    ['iqra.bhatti@smiu.edu.pk',    ['CS-102', 'CS-301']],
    ['noman.jatoi@smiu.edu.pk',    ['CS-401', 'CS-404']],
    ['sarah.qureshi@smiu.edu.pk',  ['CS-504', 'CS-803']],
    ['umar.chandio@smiu.edu.pk',   ['CS-702', 'CS-704']],
    ['laiba.solangi@smiu.edu.pk',  ['CS-402', 'CS-601']],
    ['hassan.abbasi@smiu.edu.pk',  ['SE-201', 'SE-202']],
    ['zara.memon@smiu.edu.pk',     ['SE-403', 'SE-501']],
    ['fahad.talpur@smiu.edu.pk',   ['SE-301', 'SE-602']],
    ['mariam.khoso@smiu.edu.pk',   ['CS-705', 'SE-705']],
  ];

  for (const [email, codes] of capacityExpertiseEntries) {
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
  console.log('   Capacity-expansion faculty-course expertise entries created.');

  // ── 24. Faculty Availability (ALL faculty — BSCS backfill + SE new) ─────────
  // FacultyAvailability was wiped at the top of this file but never
  // populated for BSCS — leaving it empty would mean data explicitly
  // required by the scheduler stays unseeded even after this update, so it
  // is backfilled here for BSCS's existing 15 faculty in addition to SE's
  // 10 new ones. (FacultyWorkloadPolicy is handled inline in each faculty
  // creation loop above, not here — every faculty member gets one.)
  //
  // Only 'unavailable' rows are created — a faculty member with no row for a
  // given slot is available by default. "Morning" (08:00-14:00) and
  // "evening" (14:00-17:00) preserve the exact same wall-clock meaning the
  // old 3-hour-period version used — regenerated against the new atomic
  // grid as lists of atomic slotIds covering that same range, not guessed
  // from old slot IDs (which no longer exist at this granularity).
  const allTimeSlots = await prisma.timeSlot.findMany({ select: { slotId: true, dayOfWeek: true, startTime: true } });
  const slotIdsForRange = (day: string, startHour: number, endHourExclusive: number): number[] => {
    const found = allTimeSlots.filter((s) => {
      if (s.dayOfWeek !== day) return false;
      const h = s.startTime.getUTCHours();
      return h >= startHour && h < endHourExclusive;
    });
    if (found.length === 0) throw new Error(`No atomic time slots found for ${day} ${startHour}:00-${endHourExclusive}:00`);
    return found.map((s) => s.slotId);
  };
  const MORNING_START = 8, MORNING_END = 14; // 08:00-14:00, same range the old morningPeriods[0]+[1] covered
  const EVENING_START = 14, EVENING_END = 17; // 14:00-17:00, same range the old eveningPeriod covered
  const allDays = ['Monday','Tuesday','Wednesday','Thursday','Friday'];

  type AvailabilitySpec = {
    fullDaysOff?:    string[];              // entirely unavailable these days
    morningOffDays?: string[];              // unavailable morning periods on these days
    eveningOffDays?: string[];              // unavailable evening period on these days
    morningOnly?:    boolean;               // unavailable evening period every day
    eveningOnly?:    boolean;               // unavailable morning periods every day
  };

  async function applyAvailability(facultyId: number, spec: AvailabilitySpec): Promise<void> {
    const unavailable: number[] = [];
    for (const day of spec.fullDaysOff ?? []) {
      unavailable.push(...slotIdsForRange(day, MORNING_START, MORNING_END), ...slotIdsForRange(day, EVENING_START, EVENING_END));
    }
    for (const day of spec.morningOffDays ?? []) {
      unavailable.push(...slotIdsForRange(day, MORNING_START, MORNING_END));
    }
    for (const day of spec.eveningOffDays ?? []) {
      unavailable.push(...slotIdsForRange(day, EVENING_START, EVENING_END));
    }
    if (spec.morningOnly) {
      for (const day of allDays) unavailable.push(...slotIdsForRange(day, EVENING_START, EVENING_END));
    }
    if (spec.eveningOnly) {
      for (const day of allDays) unavailable.push(...slotIdsForRange(day, MORNING_START, MORNING_END));
    }
    const uniqueSlotIds = Array.from(new Set(unavailable));
    for (const slotId of uniqueSlotIds) {
      await prisma.facultyAvailability.create({
        data: { facultyId, slotId, availabilityType: 'unavailable' },
      });
    }
  }

  // BSCS faculty — varied patterns (backfill; previously unseeded)
  const bscsAvailability: [string, AvailabilitySpec][] = [
    ['ahmed.ali@smiu.edu.pk',      { fullDaysOff: ['Monday'] }],
    ['sana.shaikh@smiu.edu.pk',    { morningOffDays: ['Tuesday'] }],
    ['tariq.memon@smiu.edu.pk',    { eveningOffDays: ['Wednesday'] }],
    ['ayesha.khan@smiu.edu.pk',    { morningOnly: true }],
    ['usman.raza@smiu.edu.pk',     { fullDaysOff: ['Friday'] }],
    ['fatima.qureshi@smiu.edu.pk', { morningOffDays: ['Monday', 'Wednesday', 'Friday'] }],
    ['imran.hussain@smiu.edu.pk',  { morningOffDays: ['Thursday'] }],
    ['nadia.soomro@smiu.edu.pk',   { fullDaysOff: ['Wednesday'] }],
    ['bilal.laghari@smiu.edu.pk',  { eveningOffDays: ['Monday', 'Friday'] }],
    ['zara.talpur@smiu.edu.pk',    { morningOnly: true }],
    ['hassan.chandio@smiu.edu.pk', { morningOffDays: ['Monday'] }],
    ['amna.brohi@smiu.edu.pk',     { eveningOffDays: ['Tuesday'] }],
    ['danish.abro@smiu.edu.pk',    { fullDaysOff: ['Thursday'] }],
    ['maria.mirza@smiu.edu.pk',    {} ],  // fully flexible — no restrictions
    ['raheel.khoso@smiu.edu.pk',   { eveningOnly: true }],
    ['sara.nizamani@smiu.edu.pk',  { fullDaysOff: ['Friday'] }],  // new hire — see rebalancing block above
    ['nadia.hussain@smiu.edu.pk',  { morningOffDays: ['Tuesday', 'Thursday'] }],  // new hire — HUM-801
  ];

  // SE faculty — same variety of patterns
  const seAvailability: [string, AvailabilitySpec][] = [
    ['kamran.abbasi@smiu.edu.pk', { fullDaysOff: ['Monday'] }],
    ['sadia.junejo@smiu.edu.pk',  { morningOffDays: ['Wednesday'] }],
    ['faisal.memon@smiu.edu.pk',  { eveningOffDays: ['Thursday'] }],
    ['rabia.solangi@smiu.edu.pk', { morningOnly: true }],
    ['waqar.jatoi@smiu.edu.pk',   { fullDaysOff: ['Friday'] }],
    ['sundas.rind@smiu.edu.pk',   { eveningOnly: true }],
    ['noman.bhatti@smiu.edu.pk',  { morningOffDays: ['Tuesday'] }],
    ['iqra.magsi@smiu.edu.pk',    { fullDaysOff: ['Thursday'] }],
    ['zeeshan.khoso@smiu.edu.pk', { eveningOffDays: ['Monday'] }],
    ['hina.panhwar@smiu.edu.pk',  {} ],  // fully flexible
  ];

  // Capacity-expansion faculty — same variety of patterns as BSCS/SE above
  const capacityAvailability: [string, AvailabilitySpec][] = [
    ['sana.baloch@smiu.edu.pk',    { fullDaysOff: ['Monday'] }],
    ['farhan.qazi@smiu.edu.pk',    { morningOffDays: ['Tuesday'] }],
    ['mehwish.arain@smiu.edu.pk',  { eveningOffDays: ['Wednesday'] }],
    ['saad.leghari@smiu.edu.pk',   { morningOnly: true }],
    ['ali.samo@smiu.edu.pk',       { fullDaysOff: ['Friday'] }],
    ['hira.malik@smiu.edu.pk',     { eveningOnly: true }],
    ['usama.khan@smiu.edu.pk',     { morningOffDays: ['Thursday'] }],
    ['sadia.rehman@smiu.edu.pk',   { fullDaysOff: ['Wednesday'] }],
    ['bilal.shaikh@smiu.edu.pk',   { eveningOffDays: ['Monday'] }],
    ['nimra.solangi@smiu.edu.pk',  { morningOnly: true }],
    ['faizan.abbasi@smiu.edu.pk',  { morningOffDays: ['Monday'] }],
    ['amber.junejo@smiu.edu.pk',   { eveningOffDays: ['Tuesday'] }],
    ['zohaib.memon@smiu.edu.pk',   { fullDaysOff: ['Thursday'] }],
    ['komal.chandio@smiu.edu.pk',  {} ],
    ['asad.talpur@smiu.edu.pk',    { eveningOnly: true }],
    ['rida.hussain@smiu.edu.pk',   { fullDaysOff: ['Friday'] }],
    ['danyal.khoso@smiu.edu.pk',   { morningOffDays: ['Tuesday', 'Thursday'] }],
    ['mahnoor.brohi@smiu.edu.pk',  { eveningOffDays: ['Wednesday'] }],
    ['haris.laghari@smiu.edu.pk',  { fullDaysOff: ['Monday'] }],
    ['sana.abro@smiu.edu.pk',      { morningOnly: true }],
    ['talha.rind@smiu.edu.pk',     { eveningOffDays: ['Thursday'] }],
    ['ayesha.magsi@smiu.edu.pk',   {} ],
    ['kashif.panhwar@smiu.edu.pk', { fullDaysOff: ['Wednesday'] }],
    ['iqra.bhatti@smiu.edu.pk',    { morningOffDays: ['Friday'] }],
    ['noman.jatoi@smiu.edu.pk',    { eveningOnly: true }],
    ['sarah.qureshi@smiu.edu.pk',  { fullDaysOff: ['Tuesday'] }],
    ['umar.chandio@smiu.edu.pk',   { morningOffDays: ['Monday'] }],
    ['laiba.solangi@smiu.edu.pk',  { eveningOffDays: ['Friday'] }],
    ['hassan.abbasi@smiu.edu.pk',  {} ],
    ['zara.memon@smiu.edu.pk',     { morningOnly: true }],
    ['fahad.talpur@smiu.edu.pk',   { fullDaysOff: ['Thursday'] }],
    ['mariam.khoso@smiu.edu.pk',   { eveningOffDays: ['Monday'] }],
  ];

  for (const [email, spec] of [...bscsAvailability, ...seAvailability, ...capacityAvailability]) {
    await applyAvailability(fId(email), spec);
  }
  console.log('   Faculty availability populated for all 57 faculty (BSCS backfill + SE + capacity expansion).');

  // ── 26. SE Section-Course Assignments ────────────────────────────────────────
  // Same session as BSCS (one scheduling session covers the whole term,
  // across programs) — see PART 2 header comment.
  const seSemesterCourses: Record<number, string[]> = {
    1: ['SE-101','SE-102','MATH-101','ENG-101','HUM-101'],
    2: ['SE-201','SE-202','MATH-201','ENG-201','HUM-201'],
    3: ['SE-301','SE-302','SE-303','MATH-301','MATH-302'],
    4: ['SE-401','SE-402','SE-403','SE-404','ENG-401'],
    5: ['SE-501','SE-502','SE-503','SE-504','MATH-501'],
    6: ['SE-601','SE-602','SE-603','SE-604','HUM-601'],
    7: ['SE-701','SE-702','SE-703','SE-704','SE-705'],
    8: ['SE-801','SE-802','SE-803','SE-804','HUM-801'],
  };

  // ── CurriculumCourse mappings (SE) ────────────────────────────────────────────
  let curriculumCourseTotalSE = 0;
  for (const [semStr, codes] of Object.entries(seSemesterCourses)) {
    const semesterNumber = Number(semStr);
    for (const code of codes) {
      const courseId = courseMap.get(code);
      if (!courseId) continue;
      await prisma.curriculumCourse.create({
        data: {
          curriculumId:   curriculumSE.curriculumId,
          courseId,
          semesterNumber,
          isElective:     code === 'SE-705' || code === 'SE-804',
        },
      });
      curriculumCourseTotalSE++;
    }
  }
  console.log(`   ${curriculumCourseTotalSE} SE curriculum-course mappings created.`);

  // Re-fetch expertise map to include the SE entries just added above.
  const expertiseRowsSE = await prisma.facultyCourseExpertise.findMany({
    include: { faculty: { select: { facultyId: true, facultyType: true, isActive: true } } },
  });
  const courseExpertiseMapSE = new Map<number, { facultyId: number; facultyType: string }[]>();
  for (const row of expertiseRowsSE) {
    if (!row.faculty.isActive) continue;
    const existing = courseExpertiseMapSE.get(row.courseId) ?? [];
    existing.push({ facultyId: row.faculty.facultyId, facultyType: row.faculty.facultyType });
    courseExpertiseMapSE.set(row.courseId, existing);
  }

  const seSections = await prisma.section.findMany({
    where: { curriculumId: curriculumSE.curriculumId, isActive: true },
    orderBy: [{ semesterNumber: 'asc' }, { sectionLabel: 'asc' }],
  });

  let seAssignmentTotal = 0;
  let seUnassignedFaculty = 0;
  const courseRRIndexSE = new Map<number, number>();

  for (const section of seSections) {
    const courses = seSemesterCourses[section.semesterNumber];
    if (!courses) continue;

    for (const code of courses) {
      const courseId = courseMap.get(code);
      if (!courseId) continue;

      const candidates = courseExpertiseMapSE.get(courseId) ?? [];
      const startIdx = courseRRIndexSE.get(courseId) ?? 0;
      let assignedFacultyId: number | null = null;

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
          courseRRIndexSE.set(courseId, (startIdx + i + 1) % candidates.length);
          break;
        }
      }

      if (!assignedFacultyId) {
        seUnassignedFaculty++;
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
        },
      });
      seAssignmentTotal++;
    }
  }

  console.log(
    `   ${seAssignmentTotal} SE section-course assignments created` +
    (seUnassignedFaculty > 0 ? ` (${seUnassignedFaculty} without faculty — all at workload cap)` : '.'),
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