-- DropIndex
DROP INDEX "Report_missionId_idx";

-- DropIndex
DROP INDEX "Visit_missionId_idx";

-- AlterTable
ALTER TABLE "Visit" ADD COLUMN     "checkInGpsUnavailableReason" TEXT,
ADD COLUMN     "checkOutGpsUnavailableReason" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Report_missionId_authorId_key" ON "Report"("missionId", "authorId");

-- CreateIndex
CREATE UNIQUE INDEX "Visit_missionId_key" ON "Visit"("missionId");

