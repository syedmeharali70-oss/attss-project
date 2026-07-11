-- AlterTable
ALTER TABLE `timetable_entries` ADD COLUMN `is_manually_edited` BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE `manual_edit_history` (
    `edit_id` INTEGER NOT NULL AUTO_INCREMENT,
    `entry_id` INTEGER NOT NULL,
    `edited_by` INTEGER NOT NULL,
    `edited_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `edit_type` ENUM('manual_edit', 'swap') NOT NULL,
    `previous_faculty_id` INTEGER NULL,
    `previous_room_id` INTEGER NULL,
    `previous_slot_id` INTEGER NULL,
    `new_faculty_id` INTEGER NULL,
    `new_room_id` INTEGER NULL,
    `new_slot_id` INTEGER NULL,
    `edit_reason` VARCHAR(500) NULL,
    `change_summary` JSON NULL,

    INDEX `ix_meh_entry`(`entry_id`),
    INDEX `ix_meh_editor`(`edited_by`),
    INDEX `ix_meh_type`(`edit_type`),
    PRIMARY KEY (`edit_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `manual_edit_history` ADD CONSTRAINT `manual_edit_history_entry_id_fkey` FOREIGN KEY (`entry_id`) REFERENCES `timetable_entries`(`entry_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `manual_edit_history` ADD CONSTRAINT `manual_edit_history_edited_by_fkey` FOREIGN KEY (`edited_by`) REFERENCES `users`(`user_id`) ON DELETE RESTRICT ON UPDATE CASCADE;
