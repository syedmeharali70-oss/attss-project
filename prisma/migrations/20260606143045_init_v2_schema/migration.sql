/*
  Warnings:

  - The primary key for the `courses` table will be changed. If it partially fails, the table could be left without primary key constraint.
  - You are about to drop the column `course_code` on the `courses` table. All the data in the column will be lost.
  - You are about to drop the column `course_name` on the `courses` table. All the data in the column will be lost.
  - You are about to drop the column `credit_hours` on the `courses` table. All the data in the column will be lost.
  - You are about to drop the column `department` on the `courses` table. All the data in the column will be lost.
  - You are about to drop the column `id` on the `courses` table. All the data in the column will be lost.
  - You are about to drop the column `lab_hours_per_week` on the `courses` table. All the data in the column will be lost.
  - You are about to drop the column `max_students_per_session` on the `courses` table. All the data in the column will be lost.
  - You are about to drop the column `required_equipment` on the `courses` table. All the data in the column will be lost.
  - You are about to drop the column `requires_lab` on the `courses` table. All the data in the column will be lost.
  - You are about to drop the column `theory_hours_per_week` on the `courses` table. All the data in the column will be lost.
  - The primary key for the `faculty` table will be changed. If it partially fails, the table could be left without primary key constraint.
  - You are about to drop the column `current_weekly_hours` on the `faculty` table. All the data in the column will be lost.
  - You are about to drop the column `employee_id` on the `faculty` table. All the data in the column will be lost.
  - You are about to drop the column `id` on the `faculty` table. All the data in the column will be lost.
  - You are about to drop the column `joining_date` on the `faculty` table. All the data in the column will be lost.
  - You are about to drop the column `specialization` on the `faculty` table. All the data in the column will be lost.
  - You are about to alter the column `faculty_type` on the `faculty` table. The data in that column could be lost. The data in that column will be cast from `Enum(EnumId(3))` to `Enum(EnumId(1))`.
  - You are about to alter the column `max_weekly_hours` on the `faculty` table. The data in that column could be lost. The data in that column will be cast from `Int` to `TinyInt`.
  - The primary key for the `rooms` table will be changed. If it partially fails, the table could be left without primary key constraint.
  - You are about to drop the column `building_id` on the `rooms` table. All the data in the column will be lost.
  - You are about to drop the column `equipment` on the `rooms` table. All the data in the column will be lost.
  - You are about to drop the column `floor_number` on the `rooms` table. All the data in the column will be lost.
  - You are about to drop the column `id` on the `rooms` table. All the data in the column will be lost.
  - You are about to drop the column `is_available` on the `rooms` table. All the data in the column will be lost.
  - You are about to drop the column `room_name` on the `rooms` table. All the data in the column will be lost.
  - You are about to drop the column `type` on the `rooms` table. All the data in the column will be lost.
  - You are about to alter the column `capacity` on the `rooms` table. The data in that column could be lost. The data in that column will be cast from `Int` to `SmallInt`.
  - The primary key for the `sections` table will be changed. If it partially fails, the table could be left without primary key constraint.
  - You are about to drop the column `id` on the `sections` table. All the data in the column will be lost.
  - You are about to drop the column `program` on the `sections` table. All the data in the column will be lost.
  - You are about to drop the column `section_name` on the `sections` table. All the data in the column will be lost.
  - You are about to drop the column `semester` on the `sections` table. All the data in the column will be lost.
  - You are about to drop the column `shift` on the `sections` table. All the data in the column will be lost.
  - You are about to drop the column `strength` on the `sections` table. All the data in the column will be lost.
  - The primary key for the `time_slots` table will be changed. If it partially fails, the table could be left without primary key constraint.
  - You are about to drop the column `duration_minutes` on the `time_slots` table. All the data in the column will be lost.
  - You are about to drop the column `id` on the `time_slots` table. All the data in the column will be lost.
  - You are about to drop the column `is_break` on the `time_slots` table. All the data in the column will be lost.
  - You are about to drop the column `slot_number` on the `time_slots` table. All the data in the column will be lost.
  - The primary key for the `users` table will be changed. If it partially fails, the table could be left without primary key constraint.
  - You are about to drop the column `id` on the `users` table. All the data in the column will be lost.
  - You are about to drop the column `name` on the `users` table. All the data in the column will be lost.
  - You are about to drop the column `password` on the `users` table. All the data in the column will be lost.
  - You are about to alter the column `email` on the `users` table. The data in that column could be lost. The data in that column will be cast from `VarChar(255)` to `VarChar(180)`.
  - You are about to alter the column `role` on the `users` table. The data in that column could be lost. The data in that column will be cast from `Enum(EnumId(6))` to `Enum(EnumId(0))`.
  - You are about to drop the `buildings` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `faculty_courses` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `faculty_wishlist` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `generation_logs` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `section_courses` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `timetable` table. If the table is not empty, all the data it contains will be lost.
  - A unique constraint covering the columns `[code]` on the table `courses` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[employee_code]` on the table `faculty` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[room_number,building]` on the table `rooms` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[curriculum_id,semester_number,section_label]` on the table `sections` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[day_of_week,start_time]` on the table `time_slots` will be added. If there are existing duplicate values, this will fail.
  - Added the required column `code` to the `courses` table without a default value. This is not possible if the table is not empty.
  - Added the required column `course_id` to the `courses` table without a default value. This is not possible if the table is not empty.
  - Added the required column `department_id` to the `courses` table without a default value. This is not possible if the table is not empty.
  - Added the required column `name` to the `courses` table without a default value. This is not possible if the table is not empty.
  - Added the required column `updated_at` to the `courses` table without a default value. This is not possible if the table is not empty.
  - Made the column `is_active` on table `courses` required. This step will fail if there are existing NULL values in that column.
  - Made the column `created_at` on table `courses` required. This step will fail if there are existing NULL values in that column.
  - Added the required column `employee_code` to the `faculty` table without a default value. This is not possible if the table is not empty.
  - Added the required column `faculty_id` to the `faculty` table without a default value. This is not possible if the table is not empty.
  - Added the required column `full_name` to the `faculty` table without a default value. This is not possible if the table is not empty.
  - Added the required column `updated_at` to the `faculty` table without a default value. This is not possible if the table is not empty.
  - Made the column `user_id` on table `faculty` required. This step will fail if there are existing NULL values in that column.
  - Made the column `is_active` on table `faculty` required. This step will fail if there are existing NULL values in that column.
  - Made the column `created_at` on table `faculty` required. This step will fail if there are existing NULL values in that column.
  - Added the required column `room_id` to the `rooms` table without a default value. This is not possible if the table is not empty.
  - Added the required column `updated_at` to the `rooms` table without a default value. This is not possible if the table is not empty.
  - Made the column `created_at` on table `rooms` required. This step will fail if there are existing NULL values in that column.
  - Added the required column `curriculum_id` to the `sections` table without a default value. This is not possible if the table is not empty.
  - Added the required column `section_id` to the `sections` table without a default value. This is not possible if the table is not empty.
  - Added the required column `section_label` to the `sections` table without a default value. This is not possible if the table is not empty.
  - Added the required column `semester_number` to the `sections` table without a default value. This is not possible if the table is not empty.
  - Made the column `is_active` on table `sections` required. This step will fail if there are existing NULL values in that column.
  - Made the column `created_at` on table `sections` required. This step will fail if there are existing NULL values in that column.
  - Added the required column `duration_mins` to the `time_slots` table without a default value. This is not possible if the table is not empty.
  - Added the required column `slot_id` to the `time_slots` table without a default value. This is not possible if the table is not empty.
  - Added the required column `slot_label` to the `time_slots` table without a default value. This is not possible if the table is not empty.
  - Made the column `is_active` on table `time_slots` required. This step will fail if there are existing NULL values in that column.
  - Added the required column `password_hash` to the `users` table without a default value. This is not possible if the table is not empty.
  - Added the required column `user_id` to the `users` table without a default value. This is not possible if the table is not empty.
  - Made the column `is_active` on table `users` required. This step will fail if there are existing NULL values in that column.
  - Made the column `created_at` on table `users` required. This step will fail if there are existing NULL values in that column.
  - Made the column `updated_at` on table `users` required. This step will fail if there are existing NULL values in that column.

*/
-- DropForeignKey
ALTER TABLE `faculty` DROP FOREIGN KEY `faculty_user_id_fkey`;

-- DropForeignKey
ALTER TABLE `faculty_courses` DROP FOREIGN KEY `faculty_courses_course_id_fkey`;

-- DropForeignKey
ALTER TABLE `faculty_courses` DROP FOREIGN KEY `faculty_courses_faculty_id_fkey`;

-- DropForeignKey
ALTER TABLE `faculty_wishlist` DROP FOREIGN KEY `faculty_wishlist_faculty_id_fkey`;

-- DropForeignKey
ALTER TABLE `generation_logs` DROP FOREIGN KEY `generation_logs_generated_by_fkey`;

-- DropForeignKey
ALTER TABLE `rooms` DROP FOREIGN KEY `rooms_building_id_fkey`;

-- DropForeignKey
ALTER TABLE `section_courses` DROP FOREIGN KEY `section_courses_assigned_faculty_id_fkey`;

-- DropForeignKey
ALTER TABLE `section_courses` DROP FOREIGN KEY `section_courses_course_id_fkey`;

-- DropForeignKey
ALTER TABLE `section_courses` DROP FOREIGN KEY `section_courses_section_id_fkey`;

-- DropForeignKey
ALTER TABLE `timetable` DROP FOREIGN KEY `timetable_course_id_fkey`;

-- DropForeignKey
ALTER TABLE `timetable` DROP FOREIGN KEY `timetable_faculty_id_fkey`;

-- DropForeignKey
ALTER TABLE `timetable` DROP FOREIGN KEY `timetable_room_id_fkey`;

-- DropForeignKey
ALTER TABLE `timetable` DROP FOREIGN KEY `timetable_section_id_fkey`;

-- DropIndex
DROP INDEX `courses_course_code_key` ON `courses`;

-- DropIndex
DROP INDEX `faculty_employee_id_key` ON `faculty`;

-- DropIndex
DROP INDEX `unique_room_building` ON `rooms`;

-- DropIndex
DROP INDEX `unique_day_slot` ON `time_slots`;

-- AlterTable
ALTER TABLE `courses` DROP PRIMARY KEY,
    DROP COLUMN `course_code`,
    DROP COLUMN `course_name`,
    DROP COLUMN `credit_hours`,
    DROP COLUMN `department`,
    DROP COLUMN `id`,
    DROP COLUMN `lab_hours_per_week`,
    DROP COLUMN `max_students_per_session`,
    DROP COLUMN `required_equipment`,
    DROP COLUMN `requires_lab`,
    DROP COLUMN `theory_hours_per_week`,
    ADD COLUMN `code` VARCHAR(20) NOT NULL,
    ADD COLUMN `course_id` INTEGER NOT NULL AUTO_INCREMENT,
    ADD COLUMN `course_type` ENUM('pure_theory', 'hybrid', 'pure_practical', 'short_course') NOT NULL DEFAULT 'pure_theory',
    ADD COLUMN `credit_lab` TINYINT NOT NULL DEFAULT 0,
    ADD COLUMN `credit_theory` TINYINT NOT NULL DEFAULT 3,
    ADD COLUMN `department_id` INTEGER NOT NULL,
    ADD COLUMN `name` VARCHAR(150) NOT NULL,
    ADD COLUMN `updated_at` DATETIME(3) NOT NULL,
    MODIFY `is_active` BOOLEAN NOT NULL DEFAULT true,
    MODIFY `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    ADD PRIMARY KEY (`course_id`);

-- AlterTable
ALTER TABLE `faculty` DROP PRIMARY KEY,
    DROP COLUMN `current_weekly_hours`,
    DROP COLUMN `employee_id`,
    DROP COLUMN `id`,
    DROP COLUMN `joining_date`,
    DROP COLUMN `specialization`,
    ADD COLUMN `designation` VARCHAR(80) NULL,
    ADD COLUMN `employee_code` VARCHAR(30) NOT NULL,
    ADD COLUMN `faculty_id` INTEGER NOT NULL AUTO_INCREMENT,
    ADD COLUMN `full_name` VARCHAR(120) NOT NULL,
    ADD COLUMN `updated_at` DATETIME(3) NOT NULL,
    MODIFY `user_id` INTEGER NOT NULL,
    MODIFY `faculty_type` ENUM('permanent', 'visiting', 'contractual') NOT NULL DEFAULT 'permanent',
    MODIFY `max_weekly_hours` TINYINT NOT NULL DEFAULT 12,
    MODIFY `is_active` BOOLEAN NOT NULL DEFAULT true,
    MODIFY `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    ADD PRIMARY KEY (`faculty_id`);

-- AlterTable
ALTER TABLE `rooms` DROP PRIMARY KEY,
    DROP COLUMN `building_id`,
    DROP COLUMN `equipment`,
    DROP COLUMN `floor_number`,
    DROP COLUMN `id`,
    DROP COLUMN `is_available`,
    DROP COLUMN `room_name`,
    DROP COLUMN `type`,
    ADD COLUMN `building` VARCHAR(80) NULL,
    ADD COLUMN `is_active` BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN `room_id` INTEGER NOT NULL AUTO_INCREMENT,
    ADD COLUMN `room_type` ENUM('lecture_hall', 'lab', 'seminar_room', 'auditorium') NOT NULL DEFAULT 'lecture_hall',
    ADD COLUMN `updated_at` DATETIME(3) NOT NULL,
    MODIFY `capacity` SMALLINT NOT NULL,
    MODIFY `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    ADD PRIMARY KEY (`room_id`);

-- AlterTable
ALTER TABLE `sections` DROP PRIMARY KEY,
    DROP COLUMN `id`,
    DROP COLUMN `program`,
    DROP COLUMN `section_name`,
    DROP COLUMN `semester`,
    DROP COLUMN `shift`,
    DROP COLUMN `strength`,
    ADD COLUMN `curriculum_id` INTEGER NOT NULL,
    ADD COLUMN `enrollment_count` SMALLINT NOT NULL DEFAULT 0,
    ADD COLUMN `section_id` INTEGER NOT NULL AUTO_INCREMENT,
    ADD COLUMN `section_label` VARCHAR(10) NOT NULL,
    ADD COLUMN `semester_number` TINYINT NOT NULL,
    MODIFY `is_active` BOOLEAN NOT NULL DEFAULT true,
    MODIFY `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    ADD PRIMARY KEY (`section_id`);

-- AlterTable
ALTER TABLE `time_slots` DROP PRIMARY KEY,
    DROP COLUMN `duration_minutes`,
    DROP COLUMN `id`,
    DROP COLUMN `is_break`,
    DROP COLUMN `slot_number`,
    ADD COLUMN `duration_mins` SMALLINT NOT NULL,
    ADD COLUMN `slot_id` INTEGER NOT NULL AUTO_INCREMENT,
    ADD COLUMN `slot_label` VARCHAR(40) NOT NULL,
    MODIFY `is_active` BOOLEAN NOT NULL DEFAULT true,
    ADD PRIMARY KEY (`slot_id`);

-- AlterTable
ALTER TABLE `users` DROP PRIMARY KEY,
    DROP COLUMN `id`,
    DROP COLUMN `name`,
    DROP COLUMN `password`,
    ADD COLUMN `password_hash` VARCHAR(255) NOT NULL,
    ADD COLUMN `user_id` INTEGER NOT NULL AUTO_INCREMENT,
    MODIFY `email` VARCHAR(180) NOT NULL,
    MODIFY `role` ENUM('admin', 'faculty', 'student') NOT NULL,
    MODIFY `is_active` BOOLEAN NOT NULL DEFAULT true,
    MODIFY `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    MODIFY `updated_at` DATETIME(3) NOT NULL,
    ADD PRIMARY KEY (`user_id`);

-- DropTable
DROP TABLE `buildings`;

-- DropTable
DROP TABLE `faculty_courses`;

-- DropTable
DROP TABLE `faculty_wishlist`;

-- DropTable
DROP TABLE `generation_logs`;

-- DropTable
DROP TABLE `section_courses`;

-- DropTable
DROP TABLE `timetable`;

-- CreateTable
CREATE TABLE `departments` (
    `department_id` INTEGER NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(120) NOT NULL,
    `code` VARCHAR(20) NOT NULL,
    `hod_faculty_id` INTEGER NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `departments_code_key`(`code`),
    PRIMARY KEY (`department_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `faculty_workload_policies` (
    `policy_id` INTEGER NOT NULL AUTO_INCREMENT,
    `faculty_id` INTEGER NOT NULL,
    `max_weekly_hours` TINYINT NULL,
    `max_courses_per_sem` TINYINT NULL,
    `contract_start` DATE NULL,
    `contract_end` DATE NULL,
    `contract_ref` VARCHAR(100) NULL,
    `notes` VARCHAR(500) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `faculty_workload_policies_faculty_id_key`(`faculty_id`),
    INDEX `ix_fwp_faculty`(`faculty_id`),
    PRIMARY KEY (`policy_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `faculty_departments` (
    `faculty_id` INTEGER NOT NULL,
    `department_id` INTEGER NOT NULL,
    `is_primary` BOOLEAN NOT NULL DEFAULT false,
    `joined_at` DATE NULL,

    INDEX `ix_fd_department`(`department_id`),
    INDEX `ix_fd_primary`(`faculty_id`, `is_primary`),
    PRIMARY KEY (`faculty_id`, `department_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `room_equipment` (
    `equipment_id` INTEGER NOT NULL AUTO_INCREMENT,
    `room_id` INTEGER NOT NULL,
    `equipment_name` VARCHAR(100) NOT NULL,
    `quantity` SMALLINT NOT NULL DEFAULT 1,

    UNIQUE INDEX `uq_room_equip`(`room_id`, `equipment_name`),
    PRIMARY KEY (`equipment_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `programs` (
    `program_id` INTEGER NOT NULL AUTO_INCREMENT,
    `department_id` INTEGER NOT NULL,
    `name` VARCHAR(120) NOT NULL,
    `code` VARCHAR(20) NOT NULL,
    `total_semesters` TINYINT NOT NULL DEFAULT 8,
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `programs_code_key`(`code`),
    INDEX `ix_program_dept`(`department_id`),
    PRIMARY KEY (`program_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `curricula` (
    `curriculum_id` INTEGER NOT NULL AUTO_INCREMENT,
    `program_id` INTEGER NOT NULL,
    `version_label` VARCHAR(40) NOT NULL,
    `effective_from` DATE NULL,
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `uq_curriculum_version`(`program_id`, `version_label`),
    PRIMARY KEY (`curriculum_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `course_session_rules` (
    `rule_id` INTEGER NOT NULL AUTO_INCREMENT,
    `course_type` ENUM('pure_theory', 'hybrid', 'pure_practical', 'short_course') NOT NULL,
    `credit_theory` TINYINT NOT NULL,
    `credit_lab` TINYINT NOT NULL,
    `entry_type` ENUM('theory', 'lab', 'tutorial') NOT NULL,
    `sessions_per_week` TINYINT NOT NULL,
    `duration_mins` SMALLINT NOT NULL,
    `room_type_required` ENUM('lecture_hall', 'lab', 'seminar_room', 'any') NOT NULL DEFAULT 'any',
    `notes` VARCHAR(255) NULL,

    UNIQUE INDEX `uq_rule`(`course_type`, `credit_theory`, `credit_lab`, `entry_type`),
    PRIMARY KEY (`rule_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `course_prerequisites` (
    `course_id` INTEGER NOT NULL,
    `prerequisite_course_id` INTEGER NOT NULL,

    PRIMARY KEY (`course_id`, `prerequisite_course_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `curriculum_courses` (
    `curriculum_id` INTEGER NOT NULL,
    `course_id` INTEGER NOT NULL,
    `semester_number` TINYINT NOT NULL,
    `is_elective` BOOLEAN NOT NULL DEFAULT false,

    INDEX `ix_cc_semester`(`curriculum_id`, `semester_number`),
    PRIMARY KEY (`curriculum_id`, `course_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `faculty_course_expertise` (
    `faculty_id` INTEGER NOT NULL,
    `course_id` INTEGER NOT NULL,

    INDEX `ix_fce_course`(`course_id`),
    PRIMARY KEY (`faculty_id`, `course_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `faculty_availability` (
    `faculty_id` INTEGER NOT NULL,
    `slot_id` INTEGER NOT NULL,
    `availability_type` ENUM('preferred', 'available', 'unavailable') NOT NULL DEFAULT 'available',

    INDEX `ix_fa_slot`(`slot_id`),
    PRIMARY KEY (`faculty_id`, `slot_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `academic_terms` (
    `term_id` INTEGER NOT NULL AUTO_INCREMENT,
    `label` VARCHAR(40) NOT NULL,
    `start_date` DATE NOT NULL,
    `end_date` DATE NOT NULL,
    `is_current` BOOLEAN NOT NULL DEFAULT false,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `academic_terms_label_key`(`label`),
    PRIMARY KEY (`term_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `scheduling_sessions` (
    `session_id` INTEGER NOT NULL AUTO_INCREMENT,
    `term_id` INTEGER NOT NULL,
    `triggered_by` INTEGER NOT NULL,
    `status` ENUM('pending', 'running', 'completed', 'failed', 'published') NOT NULL DEFAULT 'pending',
    `algorithm` VARCHAR(40) NOT NULL DEFAULT 'GA',
    `fitness_score` DOUBLE NULL,
    `hard_violations` SMALLINT NOT NULL DEFAULT 0,
    `soft_violations` SMALLINT NOT NULL DEFAULT 0,
    `generation_count` INTEGER NULL,
    `started_at` DATETIME(3) NULL,
    `finished_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `ix_ss_term`(`term_id`),
    INDEX `ix_ss_status`(`status`),
    PRIMARY KEY (`session_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `soft_constraint_config` (
    `config_id` INTEGER NOT NULL AUTO_INCREMENT,
    `session_id` INTEGER NULL,
    `constraint_name` VARCHAR(80) NOT NULL,
    `weight` DECIMAL(5, 2) NOT NULL DEFAULT 1.00,
    `description` VARCHAR(255) NULL,
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `ix_scc_session`(`session_id`),
    UNIQUE INDEX `uq_scc`(`session_id`, `constraint_name`),
    PRIMARY KEY (`config_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `section_course_assignments` (
    `assignment_id` INTEGER NOT NULL AUTO_INCREMENT,
    `session_id` INTEGER NOT NULL,
    `section_id` INTEGER NOT NULL,
    `course_id` INTEGER NOT NULL,
    `faculty_id` INTEGER NULL,
    `room_id` INTEGER NULL,
    `is_elective` BOOLEAN NOT NULL DEFAULT false,
    `is_repeat` BOOLEAN NOT NULL DEFAULT false,
    `respects_faculty_policy` BOOLEAN NOT NULL DEFAULT true,
    `override_notes` VARCHAR(255) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `ix_sca_session`(`session_id`),
    INDEX `ix_sca_section`(`section_id`),
    INDEX `ix_sca_course`(`course_id`),
    INDEX `ix_sca_faculty`(`faculty_id`),
    UNIQUE INDEX `uq_sca`(`session_id`, `section_id`, `course_id`),
    PRIMARY KEY (`assignment_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `timetable_staging` (
    `row_id` INTEGER NOT NULL AUTO_INCREMENT,
    `session_id` INTEGER NOT NULL,
    `generation` INTEGER NOT NULL DEFAULT 0,
    `chromosome` INTEGER NOT NULL DEFAULT 0,
    `section_id` INTEGER NOT NULL,
    `course_id` INTEGER NOT NULL,
    `faculty_id` INTEGER NOT NULL,
    `room_id` INTEGER NOT NULL,
    `slot_id` INTEGER NOT NULL,
    `entry_type` ENUM('theory', 'lab', 'tutorial') NOT NULL DEFAULT 'theory',
    `fitness` DOUBLE NULL,

    INDEX `ix_stg_session_gen`(`session_id`, `generation`, `chromosome`),
    INDEX `ix_stg_best`(`session_id`, `fitness`),
    PRIMARY KEY (`row_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `timetable_entries` (
    `entry_id` INTEGER NOT NULL AUTO_INCREMENT,
    `session_id` INTEGER NOT NULL,
    `section_id` INTEGER NOT NULL,
    `course_id` INTEGER NOT NULL,
    `faculty_id` INTEGER NOT NULL,
    `room_id` INTEGER NOT NULL,
    `slot_id` INTEGER NOT NULL,
    `entry_type` ENUM('theory', 'lab', 'tutorial') NOT NULL DEFAULT 'theory',
    `is_override` BOOLEAN NOT NULL DEFAULT false,

    INDEX `ix_te_session`(`session_id`),
    INDEX `ix_te_faculty`(`session_id`, `faculty_id`, `slot_id`),
    INDEX `ix_te_room`(`session_id`, `room_id`, `slot_id`),
    INDEX `ix_te_section`(`session_id`, `section_id`, `slot_id`),
    UNIQUE INDEX `uq_faculty_slot`(`session_id`, `faculty_id`, `slot_id`),
    UNIQUE INDEX `uq_room_slot`(`session_id`, `room_id`, `slot_id`),
    UNIQUE INDEX `uq_section_slot`(`session_id`, `section_id`, `slot_id`),
    PRIMARY KEY (`entry_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `constraint_violations` (
    `violation_id` INTEGER NOT NULL AUTO_INCREMENT,
    `session_id` INTEGER NOT NULL,
    `entry_id` INTEGER NULL,
    `severity` ENUM('hard', 'soft') NOT NULL,
    `violation_type` VARCHAR(80) NOT NULL,
    `description` TEXT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `ix_cv_session`(`session_id`),
    INDEX `ix_cv_severity`(`session_id`, `severity`),
    PRIMARY KEY (`violation_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `published_timetables` (
    `publish_id` INTEGER NOT NULL AUTO_INCREMENT,
    `session_id` INTEGER NOT NULL,
    `term_id` INTEGER NOT NULL,
    `published_by` INTEGER NOT NULL,
    `published_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `notes` VARCHAR(500) NULL,

    UNIQUE INDEX `published_timetables_session_id_key`(`session_id`),
    UNIQUE INDEX `published_timetables_term_id_key`(`term_id`),
    PRIMARY KEY (`publish_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `constraint_violations_archive` (
    `violation_id` INTEGER NOT NULL,
    `session_id` INTEGER NOT NULL,
    `entry_id` INTEGER NULL,
    `severity` ENUM('hard', 'soft') NOT NULL,
    `violation_type` VARCHAR(80) NOT NULL,
    `description` TEXT NULL,
    `created_at` DATETIME(3) NOT NULL,
    `archived_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `ix_cva_session`(`session_id`),
    PRIMARY KEY (`violation_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE UNIQUE INDEX `courses_code_key` ON `courses`(`code`);

-- CreateIndex
CREATE INDEX `ix_course_dept` ON `courses`(`department_id`);

-- CreateIndex
CREATE INDEX `ix_course_type` ON `courses`(`course_type`);

-- CreateIndex
CREATE UNIQUE INDEX `faculty_employee_code_key` ON `faculty`(`employee_code`);

-- CreateIndex
CREATE INDEX `ix_rooms_type_active` ON `rooms`(`room_type`, `is_active`);

-- CreateIndex
CREATE UNIQUE INDEX `uq_room_number_building` ON `rooms`(`room_number`, `building`);

-- CreateIndex
CREATE INDEX `ix_section_semester` ON `sections`(`curriculum_id`, `semester_number`);

-- CreateIndex
CREATE UNIQUE INDEX `uq_section` ON `sections`(`curriculum_id`, `semester_number`, `section_label`);

-- CreateIndex
CREATE INDEX `ix_slot_day` ON `time_slots`(`day_of_week`);

-- CreateIndex
CREATE UNIQUE INDEX `uq_slot_day_time` ON `time_slots`(`day_of_week`, `start_time`);

-- AddForeignKey
ALTER TABLE `departments` ADD CONSTRAINT `departments_hod_faculty_id_fkey` FOREIGN KEY (`hod_faculty_id`) REFERENCES `faculty`(`faculty_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `faculty` ADD CONSTRAINT `faculty_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`user_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `faculty_workload_policies` ADD CONSTRAINT `faculty_workload_policies_faculty_id_fkey` FOREIGN KEY (`faculty_id`) REFERENCES `faculty`(`faculty_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `faculty_departments` ADD CONSTRAINT `faculty_departments_faculty_id_fkey` FOREIGN KEY (`faculty_id`) REFERENCES `faculty`(`faculty_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `faculty_departments` ADD CONSTRAINT `faculty_departments_department_id_fkey` FOREIGN KEY (`department_id`) REFERENCES `departments`(`department_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `room_equipment` ADD CONSTRAINT `room_equipment_room_id_fkey` FOREIGN KEY (`room_id`) REFERENCES `rooms`(`room_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `programs` ADD CONSTRAINT `programs_department_id_fkey` FOREIGN KEY (`department_id`) REFERENCES `departments`(`department_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `curricula` ADD CONSTRAINT `curricula_program_id_fkey` FOREIGN KEY (`program_id`) REFERENCES `programs`(`program_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `courses` ADD CONSTRAINT `courses_department_id_fkey` FOREIGN KEY (`department_id`) REFERENCES `departments`(`department_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `course_prerequisites` ADD CONSTRAINT `course_prerequisites_course_id_fkey` FOREIGN KEY (`course_id`) REFERENCES `courses`(`course_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `course_prerequisites` ADD CONSTRAINT `course_prerequisites_prerequisite_course_id_fkey` FOREIGN KEY (`prerequisite_course_id`) REFERENCES `courses`(`course_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `curriculum_courses` ADD CONSTRAINT `curriculum_courses_curriculum_id_fkey` FOREIGN KEY (`curriculum_id`) REFERENCES `curricula`(`curriculum_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `curriculum_courses` ADD CONSTRAINT `curriculum_courses_course_id_fkey` FOREIGN KEY (`course_id`) REFERENCES `courses`(`course_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `faculty_course_expertise` ADD CONSTRAINT `faculty_course_expertise_faculty_id_fkey` FOREIGN KEY (`faculty_id`) REFERENCES `faculty`(`faculty_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `faculty_course_expertise` ADD CONSTRAINT `faculty_course_expertise_course_id_fkey` FOREIGN KEY (`course_id`) REFERENCES `courses`(`course_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sections` ADD CONSTRAINT `sections_curriculum_id_fkey` FOREIGN KEY (`curriculum_id`) REFERENCES `curricula`(`curriculum_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `faculty_availability` ADD CONSTRAINT `faculty_availability_faculty_id_fkey` FOREIGN KEY (`faculty_id`) REFERENCES `faculty`(`faculty_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `faculty_availability` ADD CONSTRAINT `faculty_availability_slot_id_fkey` FOREIGN KEY (`slot_id`) REFERENCES `time_slots`(`slot_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `scheduling_sessions` ADD CONSTRAINT `scheduling_sessions_term_id_fkey` FOREIGN KEY (`term_id`) REFERENCES `academic_terms`(`term_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `scheduling_sessions` ADD CONSTRAINT `scheduling_sessions_triggered_by_fkey` FOREIGN KEY (`triggered_by`) REFERENCES `users`(`user_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `soft_constraint_config` ADD CONSTRAINT `soft_constraint_config_session_id_fkey` FOREIGN KEY (`session_id`) REFERENCES `scheduling_sessions`(`session_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `section_course_assignments` ADD CONSTRAINT `section_course_assignments_session_id_fkey` FOREIGN KEY (`session_id`) REFERENCES `scheduling_sessions`(`session_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `section_course_assignments` ADD CONSTRAINT `section_course_assignments_section_id_fkey` FOREIGN KEY (`section_id`) REFERENCES `sections`(`section_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `section_course_assignments` ADD CONSTRAINT `section_course_assignments_course_id_fkey` FOREIGN KEY (`course_id`) REFERENCES `courses`(`course_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `section_course_assignments` ADD CONSTRAINT `section_course_assignments_faculty_id_fkey` FOREIGN KEY (`faculty_id`) REFERENCES `faculty`(`faculty_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `section_course_assignments` ADD CONSTRAINT `section_course_assignments_room_id_fkey` FOREIGN KEY (`room_id`) REFERENCES `rooms`(`room_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `timetable_staging` ADD CONSTRAINT `timetable_staging_session_id_fkey` FOREIGN KEY (`session_id`) REFERENCES `scheduling_sessions`(`session_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `timetable_staging` ADD CONSTRAINT `timetable_staging_section_id_fkey` FOREIGN KEY (`section_id`) REFERENCES `sections`(`section_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `timetable_staging` ADD CONSTRAINT `timetable_staging_course_id_fkey` FOREIGN KEY (`course_id`) REFERENCES `courses`(`course_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `timetable_staging` ADD CONSTRAINT `timetable_staging_faculty_id_fkey` FOREIGN KEY (`faculty_id`) REFERENCES `faculty`(`faculty_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `timetable_staging` ADD CONSTRAINT `timetable_staging_room_id_fkey` FOREIGN KEY (`room_id`) REFERENCES `rooms`(`room_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `timetable_staging` ADD CONSTRAINT `timetable_staging_slot_id_fkey` FOREIGN KEY (`slot_id`) REFERENCES `time_slots`(`slot_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `timetable_entries` ADD CONSTRAINT `timetable_entries_session_id_fkey` FOREIGN KEY (`session_id`) REFERENCES `scheduling_sessions`(`session_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `timetable_entries` ADD CONSTRAINT `timetable_entries_section_id_fkey` FOREIGN KEY (`section_id`) REFERENCES `sections`(`section_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `timetable_entries` ADD CONSTRAINT `timetable_entries_course_id_fkey` FOREIGN KEY (`course_id`) REFERENCES `courses`(`course_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `timetable_entries` ADD CONSTRAINT `timetable_entries_faculty_id_fkey` FOREIGN KEY (`faculty_id`) REFERENCES `faculty`(`faculty_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `timetable_entries` ADD CONSTRAINT `timetable_entries_room_id_fkey` FOREIGN KEY (`room_id`) REFERENCES `rooms`(`room_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `timetable_entries` ADD CONSTRAINT `timetable_entries_slot_id_fkey` FOREIGN KEY (`slot_id`) REFERENCES `time_slots`(`slot_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `constraint_violations` ADD CONSTRAINT `constraint_violations_session_id_fkey` FOREIGN KEY (`session_id`) REFERENCES `scheduling_sessions`(`session_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `constraint_violations` ADD CONSTRAINT `constraint_violations_entry_id_fkey` FOREIGN KEY (`entry_id`) REFERENCES `timetable_entries`(`entry_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `published_timetables` ADD CONSTRAINT `published_timetables_session_id_fkey` FOREIGN KEY (`session_id`) REFERENCES `scheduling_sessions`(`session_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `published_timetables` ADD CONSTRAINT `published_timetables_term_id_fkey` FOREIGN KEY (`term_id`) REFERENCES `academic_terms`(`term_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `published_timetables` ADD CONSTRAINT `published_timetables_published_by_fkey` FOREIGN KEY (`published_by`) REFERENCES `users`(`user_id`) ON DELETE RESTRICT ON UPDATE CASCADE;
