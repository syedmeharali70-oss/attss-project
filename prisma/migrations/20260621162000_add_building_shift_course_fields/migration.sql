/*
  Warnings:

  - You are about to drop the column `building` on the `rooms` table. All the data in the column will be lost.
  - A unique constraint covering the columns `[building_id,room_number]` on the table `rooms` will be added. If there are existing duplicate values, this will fail.
  - Added the required column `building_id` to the `rooms` table without a default value. This is not possible if the table is not empty.
  - Added the required column `name` to the `users` table without a default value. This is not possible if the table is not empty.

*/
-- DropIndex
DROP INDEX `uq_room_number_building` ON `rooms`;

-- AlterTable
ALTER TABLE `courses` ADD COLUMN `max_students_per_session` INTEGER NOT NULL DEFAULT 60,
    ADD COLUMN `required_equipment` VARCHAR(255) NULL;

-- AlterTable
ALTER TABLE `rooms` DROP COLUMN `building`,
    ADD COLUMN `building_id` INTEGER NOT NULL;

-- AlterTable
ALTER TABLE `sections` ADD COLUMN `shift` ENUM('MORNING', 'EVENING') NOT NULL DEFAULT 'MORNING';

-- AlterTable
ALTER TABLE `users` ADD COLUMN `name` VARCHAR(120) NOT NULL;

-- CreateTable
CREATE TABLE `buildings` (
    `building_id` INTEGER NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(120) NOT NULL,
    `code` VARCHAR(20) NOT NULL,

    UNIQUE INDEX `buildings_code_key`(`code`),
    PRIMARY KEY (`building_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE UNIQUE INDEX `uq_room_number_building` ON `rooms`(`building_id`, `room_number`);

-- AddForeignKey
ALTER TABLE `rooms` ADD CONSTRAINT `rooms_building_id_fkey` FOREIGN KEY (`building_id`) REFERENCES `buildings`(`building_id`) ON DELETE RESTRICT ON UPDATE CASCADE;
