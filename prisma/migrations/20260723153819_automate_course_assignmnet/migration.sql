-- AlterTable
ALTER TABLE `section_course_assignments` ADD COLUMN `source` ENUM('AUTO', 'MANUAL', 'IMPORT', 'COPY', 'AI') NOT NULL DEFAULT 'MANUAL';

-- AlterTable
ALTER TABLE `sections` ADD COLUMN `term_id` INTEGER NULL;

-- CreateIndex
CREATE INDEX `ix_section_term` ON `sections`(`term_id`);

-- AddForeignKey
ALTER TABLE `sections` ADD CONSTRAINT `sections_term_id_fkey` FOREIGN KEY (`term_id`) REFERENCES `academic_terms`(`term_id`) ON DELETE SET NULL ON UPDATE CASCADE;
