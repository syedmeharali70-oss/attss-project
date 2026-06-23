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
    .min(1, "Building name is required")
    .max(120, "Building name must be at most 120 characters"),
  code: z
    .string()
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
 
// ============================================================
// COURSE SCHEMA
// Course model: courseId, departmentId, code, name,
//               creditTheory, creditLab, courseType,
//               requiredEquipment, maxStudentsPerSession,
//               isActive, createdAt, updatedAt
// ============================================================
 
export const courseSchema = z.object({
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
 
export const courseUpdateSchema = courseSchema.partial().extend({
  isActive: z.boolean().optional(),
});
 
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
 
export const courseSessionRuleSchema = z.object({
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
    .max(255, "Notes must be at most 255 characters")
    .optional()
    .nullable(),
});
 
export const courseSessionRuleUpdateSchema =
  courseSessionRuleSchema.partial();
 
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
 
export const facultyUpdateSchema = facultySchema.partial().extend({
  isActive: z.boolean().optional(),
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
//                sectionLabel, enrollmentCount, shift,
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
    .min(1, "Section label is required")
    .max(10, "Section label must be at most 10 characters"),
  enrollmentCount: z
    .number()
    .int()
    .min(0, "Enrollment count cannot be negative")
    .default(0),
  shift: ShiftEnum.default("MORNING"),
});
 
export const sectionUpdateSchema = sectionSchema.partial().extend({
  isActive: z.boolean().optional(),
});
 
// ============================================================
// TIME SLOT SCHEMA
// TimeSlot model: slotId, dayOfWeek, startTime, endTime,
//                 slotLabel, durationMins, isActive
// ============================================================
 
export const timeSlotSchema = z.object({
  dayOfWeek: DayOfWeekEnum,
  startTime: z
    .string()
    .regex(/^([01]\d|2[0-3]):([0-5]\d)$/, "Start time format must be HH:MM"),
  endTime: z
    .string()
    .regex(/^([01]\d|2[0-3]):([0-5]\d)$/, "End time format must be HH:MM"),
  slotLabel: z
    .string()
    .min(1, "Slot label is required")
    .max(40, "Slot label must be at most 40 characters"),
  durationMins: z
    .number()
    .int()
    .min(30, "Duration must be at least 30 minutes")
    .max(300, "Duration must be at most 300 minutes"),
});
 
export const timeSlotUpdateSchema = timeSlotSchema.partial().extend({
  isActive: z.boolean().optional(),
});
 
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
 
// ============================================================
// ACADEMIC TERM SCHEMA
// AcademicTerm model: termId, label, startDate, endDate,
//                     isCurrent, createdAt
// ============================================================
 
// Base object (no refinement) — used to derive the update schema,
// since Zod forbids .partial() on a refined schema.
const academicTermBase = z.object({
  label: z
    .string()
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
    .min(1, "Algorithm name is required")
    .max(40, "Algorithm name must be at most 40 characters")
    .default("GA"),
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
    .min(1, "Constraint name is required")
    .max(80, "Constraint name must be at most 80 characters"),
  weight: z
    .number()
    .min(0, "Weight cannot be negative")
    .max(100, "Weight cannot exceed 100")
    .default(1.0),
  description: z
    .string()
    .max(255, "Description must be at most 255 characters")
    .optional()
    .nullable(),
});
 
export const softConstraintConfigUpdateSchema =
  softConstraintConfigSchema.partial().extend({
    isActive: z.boolean().optional(),
  });
 
// ============================================================
// SECTION COURSE ASSIGNMENT SCHEMA
// SectionCourseAssignment model: assignmentId, sessionId,
//   sectionId, courseId, facultyId, roomId, isElective,
//   isRepeat, respectsFacultyPolicy, overrideNotes, createdAt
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
  isElective: z.boolean().default(false),
  isRepeat: z.boolean().default(false),
  respectsFacultyPolicy: z.boolean().default(true),
  overrideNotes: z
    .string()
    .max(255, "Override notes must be at most 255 characters")
    .optional()
    .nullable(),
});
 
export const sectionCourseAssignmentUpdateSchema =
  sectionCourseAssignmentSchema.partial();
 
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
// UTILITY — Zod error formatter
// Used in every API route to return structured error responses.
// ============================================================
 
export function formatZodErrors(error: import("zod").ZodError) {
  return error.errors.map((err) => ({
    field: err.path.join("."),
    message: err.message,
  }));
}