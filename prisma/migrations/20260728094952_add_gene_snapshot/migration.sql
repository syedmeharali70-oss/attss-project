-- AlterTable
ALTER TABLE `constraint_violations` ADD COLUMN `gene_snapshot` JSON NULL;

-- AlterTable
ALTER TABLE `constraint_violations_archive` ADD COLUMN `gene_snapshot` JSON NULL;
