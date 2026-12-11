-- Milestone 6 review fixes:
--  1. Book Test: an optional doctor's test slip on the lab order (an evidence link, so RESTRICT).
--  2. One job application per mobile per job (two tabs or a double click cannot apply twice).
--  3. Public forms record when the person agreed to the notice (callback requests, camp registrations).
--  4. Lab orders are looked up by collection slot (per-slot capacity check at checkout).

-- AlterTable
ALTER TABLE "CallbackRequest" ADD COLUMN     "consentAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "CampRegistration" ADD COLUMN     "consentAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "LabOrder" ADD COLUMN     "rxFileId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "JobApplication_jobId_mobile_key" ON "JobApplication"("jobId", "mobile");

-- CreateIndex
CREATE INDEX "LabOrder_rxFileId_idx" ON "LabOrder"("rxFileId");

-- CreateIndex
CREATE INDEX "LabOrder_slotStart_idx" ON "LabOrder"("slotStart");

-- AddForeignKey
ALTER TABLE "LabOrder" ADD CONSTRAINT "LabOrder_rxFileId_fkey" FOREIGN KEY ("rxFileId") REFERENCES "FileObject"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
