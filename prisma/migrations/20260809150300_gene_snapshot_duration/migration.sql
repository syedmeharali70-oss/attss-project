-- AlterTable
ALTER TABLE `timetable_entries` ADD COLUMN `duration_mins` INTEGER NULL;

-- AlterTable
ALTER TABLE `timetable_version_entries` ADD COLUMN `duration_mins` INTEGER NULL;
