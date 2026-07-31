/*
  Warnings:

  - You are about to drop the column `is_elective` on the `section_course_assignments` table. All the data in the column will be lost.
  - You are about to drop the column `is_repeat` on the `section_course_assignments` table. All the data in the column will be lost.

*/
-- AlterTable
ALTER TABLE `section_course_assignments` DROP COLUMN `is_elective`,
    DROP COLUMN `is_repeat`;
