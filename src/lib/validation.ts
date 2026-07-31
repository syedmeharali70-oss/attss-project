// ============================================================
//  AUTSS — Automated University Timetable Scheduling System
//  src/lib/validation.ts
//
//  Single source of truth: prisma/schema.prisma (V2.1)
//  Every schema here maps 1-to-1 to a Prisma model or enum.
//  No legacy fields. No backward-compat shims.
//  All enum values match Prisma enum values exactly.
// ============================================================

import { z } from "zod";

// ============================================================
// ENUM MIRRORS
// Defined once here, reused in every schema that needs them.
// Values match the Prisma schema enum values exactly.
// ============================================================

export const RoleEnum = z.enum(["admin", "faculty", "student"]);

export const FacultyTypeEnum = z.enum([
  "permanent",
  "visiting",
  "contractual",
]);

export const RoomTypeEnum = z.enum([
  "lecture_hall",
  "lab",
  "seminar_room",
  "auditorium",
]);

export const CourseTypeEnum = z.enum([
  "pure_theory",
  "hybrid",
  "pure_practical",
  "short_course",
]);

export const EntryTypeEnum = z.enum(["theory", "lab", "tutorial"]);

export const RoomTypeRequiredEnum = z.enum([
  "lecture_hall",
  "lab",
  "seminar_room",
  "any",
]);

export const DayOfWeekEnum = z.enum([
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
]);

export const ShiftEnum = z.enum(["MORNING", "EVENING"]);

export const AvailabilityTypeEnum = z.enum([
  "preferred",
  "available",
  "unavailable",
]);

export const SessionStatusEnum = z.enum([
  "pending",
  "running",
  "completed",
  "failed",
  "published",
]);

export const ViolationSeverityEnum = z.enum(["hard", "soft"]);

// ============================================================
// AUTH SCHEMAS
// User model: userId, name, email, passwordHash, role,
//             isActive, createdAt, updatedAt
// ============================================================

// POST /api/auth/login
export const loginSchema = z.object({
  email: z.string().email("Invalid email format"),
  password: z.string().min(6, "Password must be at least 6 characters"),
});

// POST /api/auth/register
// name is required — User.name is non-nullable in the schema.
// role uses the Prisma enum values (lowercase).
// Application layer auth guards use uppercase strings; the DB
// stores lowercase. The API route is responsible for
// normalising the incoming role value if needed.
export const registerSchema = z.object({
  name: z
    .string()
    .min(2, "Name must be at least 2 characters")
    .max(120, "Name must be at most 120 characters"),
  email: z.string().email("Invalid email format"),
  password: z.string().min(6, "Password must be at least 6 characters"),
  role: RoleEnum,
});

// ============================================================
// BUILDING SCHEMA
// Building model: buildingId, name, code, rooms[]
// ============================================================

export const buildingSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Building name is required")
    .max(120, "Building name must be at most 120 characters"),
  code: z
    .string()
    .trim()
    .min(1, "Building code is required")
    .max(20, "Building code must be at most 20 characters"),
});

export const buildingUpdateSchema = buildingSchema.partial();

// ============================================================
// ROOM SCHEMA
// Room model: roomId, roomNumber, buildingId, roomType,
//             capacity, isActive, createdAt, updatedAt
// ============================================================

export const roomSchema = z.object({
  roomNumber: z
    .string()
    .trim()
    .min(1, "Room number is required")
    .max(20, "Room number must be at most 20 characters"),
  buildingId: z.number().int().positive("Building ID must be a positive integer"),
  roomType: RoomTypeEnum,
  capacity: z.number().int().min(1, "Capacity must be at least 1"),
});

export const roomUpdateSchema = roomSchema.partial().extend({
  isActive: z.boolean().optional(),
});

// ============================================================
// ROOM EQUIPMENT SCHEMA
// RoomEquipment model: equipmentId, roomId, equipmentName,
//                      quantity
// ============================================================

export const roomEquipmentSchema = z.object({
  roomId: z.number().int().positive("Room ID must be a positive integer"),
  equipmentName: z
    .string()
    .trim()
    .min(1, "Equipment name is required")
    .max(100, "Equipment name must be at most 100 characters"),
  quantity: z.number().int().min(1, "Quantity must be at least 1"),
});

export const roomEquipmentUpdateSchema = roomEquipmentSchema.partial();

// ============================================================
// DEPARTMENT SCHEMA
// Department model: departmentId, name, code, hodFacultyId,
//                   createdAt, updatedAt
// ============================================================

export const departmentSchema = z.object({
  name: z
    .string()
    .min(1, "Department name is required")
    .max(120, "Department name must be at most 120 characters"),
  code: z
    .string()
    .min(1, "Department code is required")
    .max(20, "Department code must be at most 20 characters"),
  hodFacultyId: z
    .number()
    .int()
    .positive("HOD Faculty ID must be a positive integer")
    .optional()
    .nullable(),
});

export const departmentUpdateSchema = departmentSchema.partial();

// ============================================================
// PROGRAM SCHEMA
// Program model: programId, departmentId, name, code,
//                totalSemesters, isActive, createdAt
// ============================================================

export const programSchema = z.object({
  departmentId: z
    .number()
    .int()
    .positive("Department ID must be a positive integer"),
  name: z
    .string()
    .min(1, "Program name is required")
    .max(120, "Program name must be at most 120 characters"),
  code: z
    .string()
    .min(1, "Program code is required")
    .max(20, "Program code must be at most 20 characters"),
  totalSemesters: z
    .number()
    .int()
    .min(1, "Total semesters must be at least 1")
    .max(12, "Total semesters must be at most 12")
    .default(8),
});

export const programUpdateSchema = programSchema.partial().extend({
  isActive: z.boolean().optional(),
});

// ============================================================
// CURRICULUM SCHEMA
// Curriculum model: curriculumId, programId, versionLabel,
//                   effectiveFrom, isActive, createdAt
// ============================================================

export const curriculumSchema = z.object({
  programId: z
    .number()
    .int()
    .positive("Program ID must be a positive integer"),
  versionLabel: z
    .string()
    .min(1, "Version label is required")
    .max(40, "Version label must be at most 40 characters"),
  effectiveFrom: z.coerce.date().optional().nullable(),
});

export const curriculumUpdateSchema = curriculumSchema.partial().extend({
  isActive: z.boolean().optional(),
});

// ============================================================
// CURRICULUM COURSE SCHEMA
// CurriculumCourse model: curriculumId, courseId,
//                         semesterNumber, isElective
// Composite PK — both IDs required on create.
// ============================================================

export const curriculumCourseSchema = z.object({
  curriculumId: z
    .number()
    .int()
    .positive("Curriculum ID must be a positive integer"),
  courseId: z
    .number()
    .int()
    .positive("Course ID must be a positive integer"),
  semesterNumber: z
    .number()
    .int()
    .min(1, "Semester number must be at least 1")
    .max(12, "Semester number must be at most 12"),
  isElective: z.boolean().default(false),
});

// PUT only allows updating semesterNumber and isElective.
// curriculumId and courseId form the composite PK and cannot be changed --
// changing them is semantically "delete this mapping, create a new one".
export const curriculumCourseUpdateSchema = z.object({
  semesterNumber: z
    .number()
    .int()
    .min(1, "Semester number must be at least 1")
    .max(12, "Semester number must be at most 12")
    .optional(),
  isElective: z.boolean().optional(),
});

// ============================================================
// COURSE SCHEMA
// Course model: courseId, departmentId, code, name,
//               creditTheory, creditLab, courseType,
//               requiredEquipment, maxStudentsPerSession,
//               isActive, createdAt, updatedAt
// ============================================================

// courseBase is the plain object — not refined — so .partial() can be
// safely called on it for the update schema (Zod 4 forbids .partial()
// on a refined schema, same fix applied to academicTermSchema earlier).
export const courseBase = z.object({
  departmentId: z
    .number()
    .int()
    .positive("Department ID must be a positive integer"),
  code: z
    .string()
    .min(1, "Course code is required")
    .max(20, "Course code must be at most 20 characters"),
  name: z
    .string()
    .min(1, "Course name is required")
    .max(150, "Course name must be at most 150 characters"),
  creditTheory: z
    .number()
    .int()
    .min(0, "Theory credits cannot be negative")
    .max(6, "Theory credits must be at most 6")
    .default(3),
  creditLab: z
    .number()
    .int()
    .min(0, "Lab credits cannot be negative")
    .max(6, "Lab credits must be at most 6")
    .default(0),
  courseType: CourseTypeEnum.default("pure_theory"),
  requiredEquipment: z
    .string()
    .max(255, "Required equipment must be at most 255 characters")
    .optional()
    .nullable(),
  maxStudentsPerSession: z
    .number()
    .int()
    .min(1, "Max students per session must be at least 1")
    .default(60),
});

// Cross-field refinements enforce courseType/credit consistency so that
// every course has a matching CourseSessionRule for the generator.
// A pure_theory course with creditLab > 0 has no matching rule and
// would be silently skipped during timetable generation.
export const courseSchema = courseBase
  .refine(
    (d) => d.courseType !== "pure_theory" || d.creditLab === 0,
    { message: "Pure theory courses cannot have lab credits", path: ["creditLab"] }
  )
  .refine(
    (d) => d.courseType !== "pure_practical" || d.creditTheory === 0,
    { message: "Pure practical courses cannot have theory credits", path: ["creditTheory"] }
  )
  .refine(
    (d) => d.courseType !== "hybrid" || (d.creditTheory > 0 && d.creditLab > 0),
    { message: "Hybrid courses must have both theory and lab credits", path: ["courseType"] }
  )
  .refine(
    (d) => d.courseType !== "short_course" || d.creditLab === 0,
    { message: "Short courses cannot have lab credits", path: ["creditLab"] }
  );

// Update schema: .partial() called on courseBase (not courseSchema),
// then cross-field checks re-applied in partial-safe form — only
// enforced when both relevant fields are present in the patch.
export const courseUpdateSchema = courseBase
  .partial()
  .extend({ isActive: z.boolean().optional() })
  .refine(
    (d) => {
      if (d.courseType === undefined || d.creditLab === undefined) return true;
      return d.courseType !== "pure_theory" || d.creditLab === 0;
    },
    { message: "Pure theory courses cannot have lab credits", path: ["creditLab"] }
  )
  .refine(
    (d) => {
      if (d.courseType === undefined || d.creditTheory === undefined) return true;
      return d.courseType !== "pure_practical" || d.creditTheory === 0;
    },
    { message: "Pure practical courses cannot have theory credits", path: ["creditTheory"] }
  )
  .refine(
    (d) => {
      if (d.courseType === undefined) return true;
      if (d.courseType !== "hybrid") return true;
      return (d.creditTheory ?? 0) > 0 && (d.creditLab ?? 0) > 0;
    },
    { message: "Hybrid courses must have both theory and lab credits", path: ["courseType"] }
  )
  .refine(
    (d) => {
      if (d.courseType === undefined || d.creditLab === undefined) return true;
      return d.courseType !== "short_course" || d.creditLab === 0;
    },
    { message: "Short courses cannot have lab credits", path: ["creditLab"] }
  );

// ============================================================
// COURSE PREREQUISITE SCHEMA
// CoursePrerequisite model: courseId, prerequisiteCourseId
// ============================================================

export const coursePrerequisiteSchema = z.object({
  courseId: z
    .number()
    .int()
    .positive("Course ID must be a positive integer"),
  prerequisiteCourseId: z
    .number()
    .int()
    .positive("Prerequisite course ID must be a positive integer"),
}).refine(
  (data) => data.courseId !== data.prerequisiteCourseId,
  { message: "A course cannot be its own prerequisite" }
);

// ============================================================
// COURSE SESSION RULE SCHEMA
// CourseSessionRule model: ruleId, courseType, creditTheory,
//   creditLab, entryType, sessionsPerWeek, durationMins,
//   roomTypeRequired, notes
// ============================================================

// courseSessionRuleBase is the plain object without refinements so that
// .partial() can be safely called for the update schema (Zod 4 forbids
// .partial() on a refined schema — same pattern used in courseSchema).
export const courseSessionRuleBase = z.object({
  courseType: CourseTypeEnum,
  creditTheory: z
    .number()
    .int()
    .min(0, "Theory credits cannot be negative")
    .max(6),
  creditLab: z
    .number()
    .int()
    .min(0, "Lab credits cannot be negative")
    .max(6),
  entryType: EntryTypeEnum,
  sessionsPerWeek: z
    .number()
    .int()
    .min(1, "Sessions per week must be at least 1")
    .max(10, "Sessions per week must be at most 10"),
  durationMins: z
    .number()
    .int()
    .min(30, "Duration must be at least 30 minutes")
    .max(300, "Duration must be at most 300 minutes"),
  roomTypeRequired: RoomTypeRequiredEnum.default("any"),
  notes: z
    .string()
    .trim()
    .max(255, "Notes must be at most 255 characters")
    .optional()
    .nullable(),
});

// Cross-field rules prevent unreachable dead configuration.
// A pure_theory rule with creditLab > 0 can never match a valid Course
// (courseSchema rejects that combination), so the generator would silently
// skip any course mapped to such a rule. Same logic for other combinations.
export const courseSessionRuleSchema = courseSessionRuleBase
  .refine(
    (d) => d.courseType !== "pure_theory" || d.creditLab === 0,
    { message: "Pure theory rules cannot have lab credits", path: ["creditLab"] }
  )
  .refine(
    (d) => d.courseType !== "pure_practical" || d.creditTheory === 0,
    { message: "Pure practical rules cannot have theory credits", path: ["creditTheory"] }
  )
  .refine(
    (d) => d.courseType !== "hybrid" || (d.creditTheory > 0 && d.creditLab > 0),
    { message: "Hybrid rules must have both theory and lab credits", path: ["courseType"] }
  )
  .refine(
    (d) => d.courseType !== "short_course" || d.creditLab === 0,
    { message: "Short course rules cannot have lab credits", path: ["creditLab"] }
  )
  .refine(
    (d) => d.courseType !== "pure_theory" || d.entryType === "theory",
    { message: "Pure theory rules must have entry type 'theory'", path: ["entryType"] }
  )
  .refine(
    (d) => d.courseType !== "pure_practical" || d.entryType === "lab",
    { message: "Pure practical rules must have entry type 'lab'", path: ["entryType"] }
  );

// Update schema: .partial() called on base (not the refined schema).
// Partial-safe refinements only fire when both fields are present.
export const courseSessionRuleUpdateSchema = courseSessionRuleBase
  .partial()
  .refine(
    (d) => {
      if (d.courseType === undefined || d.creditLab === undefined) return true;
      return d.courseType !== "pure_theory" || d.creditLab === 0;
    },
    { message: "Pure theory rules cannot have lab credits", path: ["creditLab"] }
  )
  .refine(
    (d) => {
      if (d.courseType === undefined || d.creditTheory === undefined) return true;
      return d.courseType !== "pure_practical" || d.creditTheory === 0;
    },
    { message: "Pure practical rules cannot have theory credits", path: ["creditTheory"] }
  )
  .refine(
    (d) => {
      if (d.courseType === undefined) return true;
      if (d.courseType !== "hybrid") return true;
      return (d.creditTheory ?? 0) > 0 && (d.creditLab ?? 0) > 0;
    },
    { message: "Hybrid rules must have both theory and lab credits", path: ["courseType"] }
  )
  .refine(
    (d) => {
      if (d.courseType === undefined || d.creditLab === undefined) return true;
      return d.courseType !== "short_course" || d.creditLab === 0;
    },
    { message: "Short course rules cannot have lab credits", path: ["creditLab"] }
  )
  .refine(
    (d) => {
      if (d.courseType === undefined || d.entryType === undefined) return true;
      return d.courseType !== "pure_theory" || d.entryType === "theory";
    },
    { message: "Pure theory rules must have entry type 'theory'", path: ["entryType"] }
  )
  .refine(
    (d) => {
      if (d.courseType === undefined || d.entryType === undefined) return true;
      return d.courseType !== "pure_practical" || d.entryType === "lab";
    },
    { message: "Pure practical rules must have entry type 'lab'", path: ["entryType"] }
  );

// ============================================================
// FACULTY SCHEMA
// Faculty model: facultyId, userId, employeeCode, fullName,
//                designation, maxWeeklyHours, facultyType,
//                isActive, createdAt, updatedAt
// ============================================================

export const facultySchema = z.object({
  userId: z.number().int().positive("User ID must be a positive integer"),
  employeeCode: z
    .string()
    .min(1, "Employee code is required")
    .max(30, "Employee code must be at most 30 characters"),
  fullName: z
    .string()
    .min(1, "Full name is required")
    .max(120, "Full name must be at most 120 characters"),
  designation: z
    .string()
    .max(80, "Designation must be at most 80 characters")
    .optional()
    .nullable(),
  maxWeeklyHours: z
    .number()
    .int()
    .min(1, "Max weekly hours must be at least 1")
    .max(40, "Max weekly hours must be at most 40")
    .default(12),
  facultyType: FacultyTypeEnum.default("permanent"),
});

// facultyUpdateSchema explicitly excludes userId.
// userId is the immutable identity link between Faculty and User —
// allowing it to change via PUT would silently reassign a faculty
// member to a different user account, which is never a valid operation.
export const facultyUpdateSchema = z.object({
  employeeCode: z
    .string()
    .min(1, "Employee code is required")
    .max(30, "Employee code must be at most 30 characters")
    .optional(),
  fullName: z
    .string()
    .min(1, "Full name is required")
    .max(120, "Full name must be at most 120 characters")
    .optional(),
  designation: z
    .string()
    .max(80, "Designation must be at most 80 characters")
    .optional()
    .nullable(),
  maxWeeklyHours: z
    .number()
    .int()
    .min(1, "Max weekly hours must be at least 1")
    .max(40, "Max weekly hours must be at most 40")
    .optional(),
  facultyType: FacultyTypeEnum.optional(),
  isActive: z.boolean().optional(),
});

// facultyCreateSchema is used by POST /api/faculty.
// It differs from facultySchema because:
//   - userId is NOT included (User is created inside the transaction)
//   - email + password are included (to create the linked User account)
//   - departmentId is optional (creates initial FacultyDepartment if provided)
export const facultyCreateSchema = z.object({
  email: z.string().email("Invalid email format").max(180),
  password: z.string().min(6, "Password must be at least 6 characters"),
  employeeCode: z
    .string()
    .min(1, "Employee code is required")
    .max(30, "Employee code must be at most 30 characters"),
  fullName: z
    .string()
    .min(1, "Full name is required")
    .max(120, "Full name must be at most 120 characters"),
  designation: z
    .string()
    .max(80, "Designation must be at most 80 characters")
    .optional()
    .nullable(),
  maxWeeklyHours: z
    .number()
    .int()
    .min(1, "Max weekly hours must be at least 1")
    .max(40, "Max weekly hours must be at most 40")
    .default(12),
  facultyType: FacultyTypeEnum.default("permanent"),
  departmentId: z
    .number()
    .int()
    .positive("Department ID must be a positive integer")
    .optional()
    .nullable(),
});

// ============================================================
// FACULTY WORKLOAD POLICY SCHEMA
// FacultyWorkloadPolicy model: policyId, facultyId,
//   maxWeeklyHours, maxCoursesPerSem, contractStart,
//   contractEnd, contractRef, notes, createdAt, updatedAt
// ============================================================

export const facultyWorkloadPolicySchema = z.object({
  facultyId: z
    .number()
    .int()
    .positive("Faculty ID must be a positive integer"),
  maxWeeklyHours: z
    .number()
    .int()
    .min(1)
    .max(40)
    .optional()
    .nullable(),
  maxCoursesPerSem: z
    .number()
    .int()
    .min(1)
    .max(20)
    .optional()
    .nullable(),
  contractStart: z.coerce.date().optional().nullable(),
  contractEnd: z.coerce.date().optional().nullable(),
  contractRef: z
    .string()
    .max(100, "Contract reference must be at most 100 characters")
    .optional()
    .nullable(),
  notes: z
    .string()
    .max(500, "Notes must be at most 500 characters")
    .optional()
    .nullable(),
});

export const facultyWorkloadPolicyUpdateSchema =
  facultyWorkloadPolicySchema.partial();

// Bulk contract renewal — one new contractEnd applied to every listed faculty.
export const facultyWorkloadPolicyBulkRenewSchema = z.object({
  facultyIds: z
    .array(z.number().int().positive())
    .min(1, "Select at least one faculty member to renew"),
  contractEnd: z.coerce.date(),
});

// ============================================================
// FACULTY DEPARTMENT SCHEMA
// FacultyDepartment model: facultyId, departmentId,
//                          isPrimary, joinedAt
// ============================================================

export const facultyDepartmentSchema = z.object({
  facultyId: z
    .number()
    .int()
    .positive("Faculty ID must be a positive integer"),
  departmentId: z
    .number()
    .int()
    .positive("Department ID must be a positive integer"),
  isPrimary: z.boolean().default(false),
  joinedAt: z.coerce.date().optional().nullable(),
});

// ============================================================
// FACULTY COURSE EXPERTISE SCHEMA
// FacultyCourseExpertise model: facultyId, courseId
// ============================================================

export const facultyCourseExpertiseSchema = z.object({
  facultyId: z
    .number()
    .int()
    .positive("Faculty ID must be a positive integer"),
  courseId: z
    .number()
    .int()
    .positive("Course ID must be a positive integer"),
});

// ============================================================
// SECTION SCHEMA
// Section model: sectionId, curriculumId, semesterNumber,
//                sectionLabel, enrollmentCount, shift, termId,
//                isActive, createdAt
// ============================================================

export const sectionSchema = z.object({
  curriculumId: z
    .number()
    .int()
    .positive("Curriculum ID must be a positive integer"),
  semesterNumber: z
    .number()
    .int()
    .min(1, "Semester number must be at least 1")
    .max(12, "Semester number must be at most 12"),
  sectionLabel: z
    .string()
    .trim()
    .min(1, "Section label is required")
    .max(10, "Section label must be at most 10 characters"),
  enrollmentCount: z
    .number()
    .int()
    .min(0, "Enrollment count cannot be negative")
    .default(0),
  shift: ShiftEnum.default("MORNING"),
  // NEW (Planning redesign, Milestone 2) — optional so existing callers
  // and legacy sections are unaffected. Set to associate a section with
  // the academic term it belongs to; this is what lets the scheduling
  // session's planning step know which sections to include.
  termId: z
    .number()
    .int()
    .positive("Term ID must be a positive integer")
    .nullable()
    .optional(),
});

export const sectionUpdateSchema = sectionSchema.partial().extend({
  isActive: z.boolean().optional(),
});

// Clone all of one term's sections into a different term — creates new
// Section rows rather than moving the source term's existing rows.
export const sectionCloneForTermSchema = z.object({
  sourceTermId: z
    .number()
    .int()
    .positive("Source term ID must be a positive integer"),
  targetTermId: z
    .number()
    .int()
    .positive("Target term ID must be a positive integer"),
}).refine((data) => data.sourceTermId !== data.targetTermId, {
  message: "Source and target term must be different",
  path: ["targetTermId"],
});

// ============================================================
// TIME SLOT SCHEMA
// TimeSlot model: slotId, dayOfWeek, startTime, endTime,
//                 slotLabel, durationMins, isActive
// ============================================================

// timeSlotBase is the plain object without refinements so .partial()
// can be safely called for the update schema (Zod 4 forbids .partial()
// on a refined schema — same pattern as courseBase, courseSessionRuleBase,
// academicTermBase).
// durationMins is intentionally absent — it is computed from startTime and
// endTime in the route handler to prevent the generator receiving
// inconsistent slot durations.
export const timeSlotBase = z.object({
  dayOfWeek: DayOfWeekEnum,
  startTime: z
    .string()
    .regex(/^([01]\d|2[0-3]):([0-5]\d)$/, "Start time must be in HH:MM format (24-hour)"),
  endTime: z
    .string()
    .regex(/^([01]\d|2[0-3]):([0-5]\d)$/, "End time must be in HH:MM format (24-hour)"),
  slotLabel: z
    .string()
    .trim()
    .min(1, "Slot label is required")
    .max(40, "Slot label must be at most 40 characters"),
});

// Create schema — adds startTime < endTime cross-field rule.
// HH:MM string comparison is lexicographically equivalent to temporal
// order for 24-hour time.
export const timeSlotSchema = timeSlotBase.refine(
  (d) => d.startTime < d.endTime,
  { message: "End time must be after start time", path: ["endTime"] }
);

// Update schema — partial of base (not the refined schema) with a
// partial-safe time-order refinement that only fires when both are present.
export const timeSlotUpdateSchema = timeSlotBase
  .partial()
  .extend({ isActive: z.boolean().optional() })
  .refine(
    (d) => {
      if (d.startTime === undefined || d.endTime === undefined) return true;
      return d.startTime < d.endTime;
    },
    { message: "End time must be after start time", path: ["endTime"] }
  );

// ============================================================
// FACULTY AVAILABILITY SCHEMA
// FacultyAvailability model: facultyId, slotId,
//                            availabilityType
// ============================================================

export const facultyAvailabilitySchema = z.object({
  facultyId: z
    .number()
    .int()
    .positive("Faculty ID must be a positive integer"),
  slotId: z
    .number()
    .int()
    .positive("Slot ID must be a positive integer"),
  availabilityType: AvailabilityTypeEnum.default("available"),
});

// PUT only allows updating availabilityType.
// facultyId and slotId form the composite PK and cannot be changed —
// changing them is semantically "delete this record, create a new one".
export const facultyAvailabilityUpdateSchema = z.object({
  availabilityType: AvailabilityTypeEnum,
});

// ============================================================
// ACADEMIC TERM SCHEMA
// AcademicTerm model: termId, label, startDate, endDate,
//                     isCurrent, createdAt
// ============================================================

// Base object (no refinement) — exported so the PUT handler can use it for
// type inference on the merge-then-validate pattern (Zod forbids .partial()
// on a refined schema — same pattern as courseBase and courseSessionRuleBase).
export const academicTermBase = z.object({
  label: z
    .string()
    .trim()
    .min(1, "Term label is required")
    .max(40, "Term label must be at most 40 characters"),
  startDate: z.coerce.date(),
  endDate: z.coerce.date(),
  isCurrent: z.boolean().default(false),
});

// Create schema — applies the date-order refinement.
export const academicTermSchema = academicTermBase.refine(
  (data) => data.endDate > data.startDate,
  { message: "End date must be after start date", path: ["endDate"] }
);

// Update schema — partial of the base, then re-applies the date
// check only when BOTH dates are present in the patch.
export const academicTermUpdateSchema = academicTermBase
  .partial()
  .refine(
    (data) =>
      data.startDate === undefined ||
      data.endDate === undefined ||
      data.endDate > data.startDate,
    { message: "End date must be after start date", path: ["endDate"] }
  );

// ============================================================
// SCHEDULING SESSION SCHEMA
// SchedulingSession model: sessionId, termId, triggeredBy,
//   status, algorithm, fitnessScore, hardViolations,
//   softViolations, generationCount, startedAt, finishedAt,
//   createdAt
// Only termId and algorithm are admin-supplied on creation.
// All other fields are written by the algorithm engine itself.
// ============================================================

export const schedulingSessionCreateSchema = z.object({
  termId: z
    .number()
    .int()
    .positive("Term ID must be a positive integer"),
  algorithm: z
    .string()
    .trim()
    .min(1, "Algorithm name is required")
    .max(40, "Algorithm name must be at most 40 characters")
    .default("GA"),
});

// Admin update schema — only algorithm (when pending) and status (failed→pending reset).
// All generator metadata fields are written exclusively by the engine, not the admin.
export const schedulingSessionUpdateSchema = z.object({
  algorithm: z
    .string()
    .trim()
    .min(1, "Algorithm name is required")
    .max(40, "Algorithm name must be at most 40 characters")
    .optional(),
  status: SessionStatusEnum.optional(),
});

// Status update — used by the engine to patch its own session row.
export const schedulingSessionStatusSchema = z.object({
  status: SessionStatusEnum,
  fitnessScore: z.number().optional().nullable(),
  hardViolations: z.number().int().min(0).optional(),
  softViolations: z.number().int().min(0).optional(),
  generationCount: z.number().int().min(0).optional().nullable(),
  startedAt: z.coerce.date().optional().nullable(),
  finishedAt: z.coerce.date().optional().nullable(),
});

// ============================================================
// SOFT CONSTRAINT CONFIG SCHEMA
// SoftConstraintConfig model: configId, sessionId,
//   constraintName, weight, description, isActive,
//   createdAt, updatedAt
// sessionId is nullable (null = global default template).
// ============================================================

export const softConstraintConfigSchema = z.object({
  sessionId: z
    .number()
    .int()
    .positive("Session ID must be a positive integer")
    .optional()
    .nullable(),
  constraintName: z
    .string()
    .trim()
    .min(1, "Constraint name is required")
    .max(80, "Constraint name must be at most 80 characters"),
  weight: z
    .number()
    .min(0, "Weight cannot be negative")
    .max(100, "Weight cannot exceed 100")
    .default(1.0),
  description: z
    .string()
    .trim()
    .max(255, "Description must be at most 255 characters")
    .optional()
    .nullable(),
  isActive: z.boolean().optional(),
});

// Update schema: partial of the full schema (no refinements → Zod 4 safe).
// isActive is already in the base schema so it's automatically included.
export const softConstraintConfigUpdateSchema =
  softConstraintConfigSchema.partial();

// ============================================================
// SECTION COURSE ASSIGNMENT SCHEMA
// SectionCourseAssignment model: assignmentId, sessionId,
//   sectionId, courseId, facultyId, roomId,
//   respectsFacultyPolicy, overrideNotes, createdAt
// ============================================================

export const sectionCourseAssignmentSchema = z.object({
  sessionId: z
    .number()
    .int()
    .positive("Session ID must be a positive integer"),
  sectionId: z
    .number()
    .int()
    .positive("Section ID must be a positive integer"),
  courseId: z
    .number()
    .int()
    .positive("Course ID must be a positive integer"),
  facultyId: z
    .number()
    .int()
    .positive("Faculty ID must be a positive integer")
    .optional()
    .nullable(),
  roomId: z
    .number()
    .int()
    .positive("Room ID must be a positive integer")
    .optional()
    .nullable(),
  respectsFacultyPolicy: z.boolean().default(true),
  overrideNotes: z
    .string()
    .trim()
    .max(255, "Override notes must be at most 255 characters")
    .optional()
    .nullable(),
});

// Update schema excludes identity fields (sessionId, sectionId, courseId).
// These form the composite unique key — changing them would be semantically
// equivalent to deleting and recreating the assignment in a different context.
// Only the generator hint fields and policy flags may be updated after creation.
export const sectionCourseAssignmentUpdateSchema = z.object({
  facultyId: z
    .number()
    .int()
    .positive("Faculty ID must be a positive integer")
    .optional()
    .nullable(),
  roomId: z
    .number()
    .int()
    .positive("Room ID must be a positive integer")
    .optional()
    .nullable(),
  respectsFacultyPolicy: z.boolean().optional(),
  overrideNotes: z
    .string()
    .trim()
    .max(255, "Override notes must be at most 255 characters")
    .optional()
    .nullable(),
});

// ============================================================
// PUBLISHED TIMETABLE SCHEMA
// PublishedTimetable model: publishId, sessionId, termId,
//                           publishedBy, publishedAt, notes
// ============================================================

export const publishedTimetableSchema = z.object({
  sessionId: z
    .number()
    .int()
    .positive("Session ID must be a positive integer"),
  termId: z
    .number()
    .int()
    .positive("Term ID must be a positive integer"),
  notes: z
    .string()
    .max(500, "Notes must be at most 500 characters")
    .optional()
    .nullable(),
});


// ============================================================
// PHASE 20 — Publish Workflow
// ============================================================

/**
 * Request body schema for POST /api/scheduling-sessions/[id]/publish.
 * sessionId comes from the URL param; termId is derived from the session row.
 * Only the optional notes field is accepted from the client.
 */
export const publishBodySchema = z.object({
  notes: z
    .string()
    .max(500, 'Notes must be at most 500 characters')
    .optional()
    .nullable(),
});

// ============================================================
// PHASE 16B — Clone Session
// ============================================================

/**
 * Request body schema for POST /api/scheduling-sessions/clone.
 *
 * Two refinements enforced at the schema layer:
 *   1. sourceSessionId !== targetSessionId — cannot clone a session into itself.
 *   2. At least one of cloneAssignments or cloneConstraintConfigs must be true —
 *      a clone request that copies nothing is always a client mistake.
 */
export const cloneSessionSchema = z
  .object({
    sourceSessionId: z
      .number({ error: 'sourceSessionId is required' })
      .int('sourceSessionId must be an integer')
      .positive('sourceSessionId must be a positive integer'),
    targetSessionId: z
      .number({ error: 'targetSessionId is required' })
      .int('targetSessionId must be an integer')
      .positive('targetSessionId must be a positive integer'),
    cloneAssignments: z.boolean(),
    cloneConstraintConfigs: z.boolean(),
  })
  .refine((d) => d.sourceSessionId !== d.targetSessionId, {
    message: 'Source and target sessions must be different',
    path:    ['targetSessionId'],
  })
  .refine((d) => d.cloneAssignments || d.cloneConstraintConfigs, {
    message: 'At least one of cloneAssignments or cloneConstraintConfigs must be true',
  });

// ============================================================
// PHASE 22 — Consumer Timetable Read Layer
// ============================================================

/**
 * Validates the termId URL segment used by all four consumer timetable endpoints.
 * Each route validates its own second URL param (facultyId, sectionId, etc.) inline,
 * consistent with how other routes in this project handle URL param parsing.
 */
export const consumerTimetableParamSchema = z.object({
  termId: z.coerce
    .number()
    .int('termId must be an integer')
    .positive('termId must be a positive integer'),
});

// ============================================================
// PHASE 18 — Timetable Result View
// ============================================================

/**
 * Parses and validates the `sessionId` query parameter used by both
 * GET /api/timetable-entries and GET /api/timetable-staging.
 * sessionId must be a positive integer. Returns a typed { sessionId: number }.
 */
export const timetableSessionParamSchema = z.object({
  sessionId: z.coerce
    .number()
    .int('sessionId must be an integer')
    .positive('sessionId must be a positive integer'),
});

// ============================================================
// PHASE 25 — Manual Timetable Editing
// ============================================================

/**
 * Request body schema for PATCH /api/timetable-entries/[entryId].
 *
 * At least one of facultyId, roomId, or slotId must be present — a request
 * that changes nothing is always a client mistake and is rejected with 400.
 *
 * editReason is optional free-text (≤ 500 chars) for administrative context.
 * It is stored in ManualEditHistory.editReason and becomes the "why" component
 * of the who/what/when/why audit record when Phase 28 lands.
 */
export const editTimetableEntrySchema = z
  .object({
    facultyId:  z.number().int('facultyId must be an integer').positive('facultyId must be positive').optional(),
    roomId:     z.number().int('roomId must be an integer').positive('roomId must be positive').optional(),
    slotId:     z.number().int('slotId must be an integer').positive('slotId must be positive').optional(),
    editReason: z.string().max(500, 'editReason must be at most 500 characters').optional().nullable(),
  })
  .refine(
    (d) => d.facultyId !== undefined || d.roomId !== undefined || d.slotId !== undefined,
    { message: 'At least one of facultyId, roomId, or slotId must be provided' },
  );

/**
 * Request body schema for POST /api/timetable-entries/swap.
 *
 * Atomically exchanges one field (faculty, room, or slot) between two entries.
 * Both entries must belong to the same session; they must be different entries.
 *
 * editReason follows the same semantics as in editTimetableEntrySchema.
 */
export const swapTimetableEntriesSchema = z
  .object({
    entryIdA:   z.number({ error: 'entryIdA is required' }).int('entryIdA must be an integer').positive('entryIdA must be positive'),
    entryIdB:   z.number({ error: 'entryIdB is required' }).int('entryIdB must be an integer').positive('entryIdB must be positive'),
    swapField:  z.enum(['faculty', 'room', 'slot'], {
      error: "swapField must be 'faculty', 'room', or 'slot'",
    }),
    editReason: z.string().max(500, 'editReason must be at most 500 characters').optional().nullable(),
  })
  .refine(
    (d) => d.entryIdA !== d.entryIdB,
    { message: 'entryIdA and entryIdB must be different', path: ['entryIdB'] },
  );

// ============================================================
// UTILITY — Zod error formatter
// Used in every API route to return structured error responses.
// ============================================================

// ============================================================
// PHASE 27 — Timetable Versioning & Rollback
// ============================================================

/**
 * Body schema for POST /api/timetable-versions.
 * Creates an explicit named snapshot of the current live timetable.
 * Only available for terms that have an active published timetable.
 */
export const createVersionSchema = z.object({
  termId:      z.number().int('termId must be an integer').positive('termId must be a positive integer'),
  label:       z.string().trim().min(1, 'label is required').max(100, 'label must be at most 100 characters'),
  description: z.string().trim().max(500, 'description must be at most 500 characters').optional().nullable(),
});

/**
 * Body schema for POST /api/timetable-versions/[versionId]/rollback.
 * Restores the live timetable to the state recorded in a named version.
 * Always creates a NEW immutable version (never reactivates the old one).
 * reason is stored as the new version's description and as editReason on
 * each ManualEditHistory row written by the rollback transaction.
 */
export const rollbackVersionSchema = z.object({
  reason: z.string().trim().max(500, 'reason must be at most 500 characters').optional().nullable(),
});

// ============================================================
// PHASE 24 — SCHEDULER ANALYTICS
// ============================================================

/**
 * Query parameters for GET /api/analytics/sessions.
 * All filters are optional; omitting all returns data across all sessions.
 * `preset` is a convenience shorthand resolved server-side:
 *   "7d"  → last 7 days   (from = NOW - 7 days)
 *   "30d" → last 30 days
 *   "90d" → last 90 days
 * If both `preset` and `from`/`to` are supplied, `from`/`to` take precedence.
 */
export const analyticsQuerySchema = z.object({
  termId:  z.coerce.number().int().positive().optional(),
  from:    z.string().datetime({ offset: true }).optional(),
  to:      z.string().datetime({ offset: true }).optional(),
  preset:  z.enum(['7d', '30d', '90d']).optional(),
  page:    z.coerce.number().int().min(1).optional().default(1),
  pageSize: z.coerce.number().int().min(1).max(200).optional().default(25),
  sortBy:  z.enum([
    'createdAt', 'fitnessScore', 'hardViolations', 'softViolations',
  ]).optional().default('createdAt'),
  sortDir: z.enum(['asc', 'desc']).optional().default('desc'),
});

export type AnalyticsQuery = z.infer<typeof analyticsQuerySchema>;

// ============================================================
// PHASE 28 — AUDIT LOG
// ============================================================

/**
 * Query parameters for GET /api/audit-log.
 * All filters are optional; omitting them returns all records
 * subject to pagination defaults (page 1, pageSize 50).
 */
export const auditLogQuerySchema = z.object({
  termId:      z.coerce.number().int().positive().optional(),
  sessionId:   z.coerce.number().int().positive().optional(),
  entityType:  z.enum([
    'timetable_entry',
    'scheduling_session',
    'published_timetable',
    'timetable_version',
  ]).optional(),
  action: z.enum([
    'manual_edit',
    'swap',
    'rollback',
    'session_run',
    'publish',
    'clone',
    'version_created',
  ]).optional(),
  performedBy: z.coerce.number().int().positive().optional(),
  from:        z.string().datetime({ offset: true }).optional(),
  to:          z.string().datetime({ offset: true }).optional(),
  page:        z.coerce.number().int().min(1).optional().default(1),
  pageSize:    z.coerce.number().int().min(1).max(200).optional().default(50),
}).refine(
  (data) => {
    if (data.from !== undefined && data.to !== undefined) {
      return new Date(data.from) <= new Date(data.to);
    }
    return true;
  },
  {
    message: '`from` must be earlier than or equal to `to`',
    path:    ['from'],
  },
);

export type AuditLogQuery = z.infer<typeof auditLogQuerySchema>;

// ============================================================
// UTILITY — Zod error formatter
// Used in every API route to return structured error responses.
// ============================================================

export function formatZodErrors(error: import("zod").ZodError) {
  // Zod 4 removed ZodError.errors (v3 alias); only .issues remains.
  return error.issues.map((err) => ({
    field: err.path.join("."),
    message: err.message,
  }));
}