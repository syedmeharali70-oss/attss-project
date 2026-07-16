-- AlterTable
ALTER TABLE `manual_edit_history` ADD COLUMN `source_version_id` INTEGER NULL,
    MODIFY `edit_type` ENUM('manual_edit', 'swap', 'rollback') NOT NULL;

-- AlterTable
ALTER TABLE `published_timetables` ADD COLUMN `active_version_id` INTEGER NULL;

-- CreateTable
CREATE TABLE `timetable_versions` (
    `version_id` INTEGER NOT NULL AUTO_INCREMENT,
    `term_id` INTEGER NOT NULL,
    `session_id` INTEGER NOT NULL,
    `version_number` INTEGER NOT NULL,
    `label` VARCHAR(100) NOT NULL,
    `description` VARCHAR(500) NULL,
    `created_by` INTEGER NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `entry_count` INTEGER NOT NULL,

    INDEX `ix_tv_term`(`term_id`),
    INDEX `ix_tv_session`(`session_id`),
    UNIQUE INDEX `uq_tv_term_version`(`term_id`, `version_number`),
    PRIMARY KEY (`version_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `timetable_version_entries` (
    `version_entry_id` INTEGER NOT NULL AUTO_INCREMENT,
    `version_id` INTEGER NOT NULL,
    `entry_id` INTEGER NOT NULL,
    `section_id` INTEGER NOT NULL,
    `course_id` INTEGER NOT NULL,
    `faculty_id` INTEGER NOT NULL,
    `room_id` INTEGER NOT NULL,
    `slot_id` INTEGER NOT NULL,
    `entry_type` ENUM('theory', 'lab', 'tutorial') NOT NULL,
    `is_override` BOOLEAN NOT NULL,
    `is_manually_edited` BOOLEAN NOT NULL,

    INDEX `ix_tve_version`(`version_id`),
    INDEX `ix_tve_entry`(`entry_id`),
    INDEX `ix_tve_section_slot`(`version_id`, `section_id`, `slot_id`),
    PRIMARY KEY (`version_entry_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `ix_meh_source_version` ON `manual_edit_history`(`source_version_id`);

-- AddForeignKey
ALTER TABLE `published_timetables` ADD CONSTRAINT `published_timetables_active_version_id_fkey` FOREIGN KEY (`active_version_id`) REFERENCES `timetable_versions`(`version_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `manual_edit_history` ADD CONSTRAINT `manual_edit_history_source_version_id_fkey` FOREIGN KEY (`source_version_id`) REFERENCES `timetable_versions`(`version_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `timetable_versions` ADD CONSTRAINT `timetable_versions_term_id_fkey` FOREIGN KEY (`term_id`) REFERENCES `academic_terms`(`term_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `timetable_versions` ADD CONSTRAINT `timetable_versions_session_id_fkey` FOREIGN KEY (`session_id`) REFERENCES `scheduling_sessions`(`session_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `timetable_versions` ADD CONSTRAINT `timetable_versions_created_by_fkey` FOREIGN KEY (`created_by`) REFERENCES `users`(`user_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `timetable_version_entries` ADD CONSTRAINT `timetable_version_entries_version_id_fkey` FOREIGN KEY (`version_id`) REFERENCES `timetable_versions`(`version_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `timetable_version_entries` ADD CONSTRAINT `timetable_version_entries_section_id_fkey` FOREIGN KEY (`section_id`) REFERENCES `sections`(`section_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `timetable_version_entries` ADD CONSTRAINT `timetable_version_entries_course_id_fkey` FOREIGN KEY (`course_id`) REFERENCES `courses`(`course_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `timetable_version_entries` ADD CONSTRAINT `timetable_version_entries_faculty_id_fkey` FOREIGN KEY (`faculty_id`) REFERENCES `faculty`(`faculty_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `timetable_version_entries` ADD CONSTRAINT `timetable_version_entries_room_id_fkey` FOREIGN KEY (`room_id`) REFERENCES `rooms`(`room_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `timetable_version_entries` ADD CONSTRAINT `timetable_version_entries_slot_id_fkey` FOREIGN KEY (`slot_id`) REFERENCES `time_slots`(`slot_id`) ON DELETE RESTRICT ON UPDATE CASCADE;
