-- CreateTable
CREATE TABLE `audit_logs` (
    `log_id` INTEGER NOT NULL AUTO_INCREMENT,
    `entity_type` VARCHAR(50) NOT NULL,
    `entity_id` INTEGER NOT NULL,
    `action` VARCHAR(80) NOT NULL,
    `performed_by` INTEGER NOT NULL,
    `performed_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `term_id` INTEGER NULL,
    `session_id` INTEGER NULL,
    `old_value` JSON NULL,
    `new_value` JSON NULL,
    `metadata` JSON NULL,

    INDEX `ix_al_entity`(`entity_type`, `entity_id`),
    INDEX `ix_al_performer`(`performed_by`),
    INDEX `ix_al_term`(`term_id`, `performed_at`),
    INDEX `ix_al_action`(`action`, `performed_at`),
    INDEX `ix_al_performed_at`(`performed_at`),
    INDEX `ix_al_session`(`session_id`),
    PRIMARY KEY (`log_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `audit_logs` ADD CONSTRAINT `audit_logs_performed_by_fkey` FOREIGN KEY (`performed_by`) REFERENCES `users`(`user_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `audit_logs` ADD CONSTRAINT `audit_logs_term_id_fkey` FOREIGN KEY (`term_id`) REFERENCES `academic_terms`(`term_id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `audit_logs` ADD CONSTRAINT `audit_logs_session_id_fkey` FOREIGN KEY (`session_id`) REFERENCES `scheduling_sessions`(`session_id`) ON DELETE SET NULL ON UPDATE CASCADE;
