/*
  Warnings:

  - A unique constraint covering the columns `[curriculum_id,semester_number,section_label,term_id]` on the table `sections` will be added. If there are existing duplicate values, this will fail.

*/
-- DropIndex
DROP INDEX `uq_section` ON `sections`;

-- CreateIndex
CREATE UNIQUE INDEX `uq_section` ON `sections`(`curriculum_id`, `semester_number`, `section_label`, `term_id`);
