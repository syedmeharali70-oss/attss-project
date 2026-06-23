-- CreateTable
CREATE TABLE `users` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(255) NOT NULL,
    `email` VARCHAR(255) NOT NULL,
    `password` VARCHAR(255) NOT NULL,
    `role` ENUM('ADMIN', 'FACULTY', 'STUDENT') NOT NULL DEFAULT 'STUDENT',
    `is_active` BOOLEAN NULL DEFAULT true,
    `created_at` TIMESTAMP(0) NULL DEFAULT CURRENT_TIMESTAMP(0),
    `updated_at` TIMESTAMP(0) NULL,

    UNIQUE INDEX `users_email_key`(`email`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `buildings` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `building_name` VARCHAR(100) NOT NULL,
    `building_code` VARCHAR(20) NOT NULL,
    `location` VARCHAR(100) NULL,
    `is_active` BOOLEAN NULL DEFAULT true,
    `created_at` TIMESTAMP(0) NULL DEFAULT CURRENT_TIMESTAMP(0),

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `rooms` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `building_id` INTEGER NOT NULL,
    `room_name` VARCHAR(50) NOT NULL,
    `room_number` VARCHAR(20) NOT NULL,
    `capacity` INTEGER NOT NULL,
    `type` ENUM('LECTURE', 'LAB') NOT NULL DEFAULT 'LECTURE',
    `floor_number` INTEGER NULL DEFAULT 1,
    `equipment` TEXT NULL,
    `is_available` BOOLEAN NULL DEFAULT true,
    `created_at` TIMESTAMP(0) NULL DEFAULT CURRENT_TIMESTAMP(0),

    UNIQUE INDEX `unique_room_building`(`building_id`, `room_number`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `sections` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `section_name` VARCHAR(50) NOT NULL,
    `program` VARCHAR(50) NOT NULL,
    `semester` INTEGER NOT NULL,
    `strength` INTEGER NOT NULL,
    `shift` ENUM('MORNING', 'EVENING') NULL DEFAULT 'MORNING',
    `is_active` BOOLEAN NULL DEFAULT true,
    `created_at` TIMESTAMP(0) NULL DEFAULT CURRENT_TIMESTAMP(0),

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `courses` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `course_code` VARCHAR(20) NOT NULL,
    `course_name` VARCHAR(255) NOT NULL,
    `department` VARCHAR(50) NOT NULL,
    `credit_hours` INTEGER NOT NULL,
    `theory_hours_per_week` INTEGER NOT NULL DEFAULT 0,
    `lab_hours_per_week` INTEGER NOT NULL DEFAULT 0,
    `requires_lab` BOOLEAN NULL DEFAULT false,
    `required_equipment` TEXT NULL,
    `max_students_per_session` INTEGER NULL DEFAULT 60,
    `is_active` BOOLEAN NULL DEFAULT true,
    `created_at` TIMESTAMP(0) NULL DEFAULT CURRENT_TIMESTAMP(0),

    UNIQUE INDEX `courses_course_code_key`(`course_code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `faculty` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `user_id` INTEGER NULL,
    `employee_id` VARCHAR(20) NULL,
    `faculty_type` ENUM('PERMANENT', 'VISITING', 'CONTRACTUAL') NOT NULL DEFAULT 'PERMANENT',
    `specialization` TEXT NULL,
    `max_weekly_hours` INTEGER NOT NULL DEFAULT 18,
    `current_weekly_hours` DECIMAL(5, 2) NULL DEFAULT 0.00,
    `joining_date` DATE NULL,
    `is_active` BOOLEAN NULL DEFAULT true,
    `created_at` TIMESTAMP(0) NULL DEFAULT CURRENT_TIMESTAMP(0),

    UNIQUE INDEX `faculty_user_id_key`(`user_id`),
    UNIQUE INDEX `faculty_employee_id_key`(`employee_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `faculty_courses` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `faculty_id` INTEGER NOT NULL,
    `course_id` INTEGER NOT NULL,
    `competency_level` ENUM('EXPERT', 'PROFICIENT', 'FAMILIAR') NULL DEFAULT 'PROFICIENT',
    `is_preferred` BOOLEAN NULL DEFAULT false,
    `created_at` TIMESTAMP(0) NULL DEFAULT CURRENT_TIMESTAMP(0),

    UNIQUE INDEX `unique_faculty_course`(`faculty_id`, `course_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `section_courses` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `section_id` INTEGER NOT NULL,
    `course_id` INTEGER NOT NULL,
    `assigned_faculty_id` INTEGER NULL,
    `weekly_theory_slots_needed` INTEGER NOT NULL DEFAULT 0,
    `weekly_lab_slots_needed` INTEGER NOT NULL DEFAULT 0,
    `is_assigned` BOOLEAN NULL DEFAULT false,
    `created_at` TIMESTAMP(0) NULL DEFAULT CURRENT_TIMESTAMP(0),

    UNIQUE INDEX `unique_section_course`(`section_id`, `course_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `faculty_wishlist` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `faculty_id` INTEGER NOT NULL,
    `day_of_week` ENUM('Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday') NOT NULL,
    `preferred_start_time` TIME(0) NOT NULL,
    `preferred_end_time` TIME(0) NOT NULL,
    `priority` ENUM('HIGH', 'MEDIUM', 'LOW') NULL DEFAULT 'MEDIUM',
    `reason` TEXT NULL,
    `is_active` BOOLEAN NULL DEFAULT true,
    `created_at` TIMESTAMP(0) NULL DEFAULT CURRENT_TIMESTAMP(0),

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `time_slots` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `day_of_week` ENUM('Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday') NOT NULL,
    `slot_number` INTEGER NOT NULL,
    `start_time` TIME(0) NOT NULL,
    `end_time` TIME(0) NOT NULL,
    `duration_minutes` INTEGER NULL DEFAULT 60,
    `is_break` BOOLEAN NULL DEFAULT false,
    `is_active` BOOLEAN NULL DEFAULT true,

    UNIQUE INDEX `unique_day_slot`(`day_of_week`, `slot_number`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `timetable` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `day_of_week` ENUM('Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday') NOT NULL,
    `start_time` TIME(0) NOT NULL,
    `end_time` TIME(0) NOT NULL,
    `course_id` INTEGER NOT NULL,
    `faculty_id` INTEGER NOT NULL,
    `room_id` INTEGER NOT NULL,
    `section_id` INTEGER NOT NULL,
    `class_type` ENUM('THEORY', 'LAB') NOT NULL DEFAULT 'THEORY',
    `credit_hours` DECIMAL(3, 1) NOT NULL,
    `generation_batch` INTEGER NULL DEFAULT 1,
    `is_active` BOOLEAN NULL DEFAULT true,
    `created_at` TIMESTAMP(0) NULL DEFAULT CURRENT_TIMESTAMP(0),
    `updated_at` TIMESTAMP(0) NULL,

    UNIQUE INDEX `unique_faculty_time`(`faculty_id`, `day_of_week`, `start_time`),
    UNIQUE INDEX `unique_room_time`(`room_id`, `day_of_week`, `start_time`),
    UNIQUE INDEX `unique_section_time`(`section_id`, `day_of_week`, `start_time`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `generation_logs` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `batch_number` INTEGER NOT NULL,
    `algorithm_used` VARCHAR(50) NULL DEFAULT 'CSP',
    `status` ENUM('RUNNING', 'SUCCESS', 'PARTIAL', 'FAILED') NULL DEFAULT 'RUNNING',
    `total_assignments` INTEGER NULL DEFAULT 0,
    `conflicts_found` INTEGER NULL DEFAULT 0,
    `conflicts_resolved` INTEGER NULL DEFAULT 0,
    `soft_constraint_score` INTEGER NULL DEFAULT 0,
    `execution_time_ms` INTEGER NULL DEFAULT 0,
    `generated_by` INTEGER NULL,
    `error_message` TEXT NULL,
    `started_at` TIMESTAMP(0) NULL DEFAULT CURRENT_TIMESTAMP(0),
    `completed_at` TIMESTAMP(0) NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `rooms` ADD CONSTRAINT `rooms_building_id_fkey` FOREIGN KEY (`building_id`) REFERENCES `buildings`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `faculty` ADD CONSTRAINT `faculty_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `faculty_courses` ADD CONSTRAINT `faculty_courses_faculty_id_fkey` FOREIGN KEY (`faculty_id`) REFERENCES `faculty`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `faculty_courses` ADD CONSTRAINT `faculty_courses_course_id_fkey` FOREIGN KEY (`course_id`) REFERENCES `courses`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `section_courses` ADD CONSTRAINT `section_courses_section_id_fkey` FOREIGN KEY (`section_id`) REFERENCES `sections`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `section_courses` ADD CONSTRAINT `section_courses_course_id_fkey` FOREIGN KEY (`course_id`) REFERENCES `courses`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `section_courses` ADD CONSTRAINT `section_courses_assigned_faculty_id_fkey` FOREIGN KEY (`assigned_faculty_id`) REFERENCES `faculty`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `faculty_wishlist` ADD CONSTRAINT `faculty_wishlist_faculty_id_fkey` FOREIGN KEY (`faculty_id`) REFERENCES `faculty`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `timetable` ADD CONSTRAINT `timetable_course_id_fkey` FOREIGN KEY (`course_id`) REFERENCES `courses`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `timetable` ADD CONSTRAINT `timetable_faculty_id_fkey` FOREIGN KEY (`faculty_id`) REFERENCES `faculty`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `timetable` ADD CONSTRAINT `timetable_room_id_fkey` FOREIGN KEY (`room_id`) REFERENCES `rooms`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `timetable` ADD CONSTRAINT `timetable_section_id_fkey` FOREIGN KEY (`section_id`) REFERENCES `sections`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `generation_logs` ADD CONSTRAINT `generation_logs_generated_by_fkey` FOREIGN KEY (`generated_by`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
