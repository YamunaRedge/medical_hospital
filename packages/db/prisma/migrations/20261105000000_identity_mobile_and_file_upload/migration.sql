-- M2 identity + files.
-- User.mobile: patient login identity for mobile OTP. A patient account can exist before any
-- Patient record does (the patients module links User.patientId when the record is created).
-- FileObject: two-step upload (presigned POST, then /complete). The hash is only known after
-- the object is uploaded and verified, so sha256 is nullable until uploadedAt is set.

-- AlterTable
ALTER TABLE "FileObject" ADD COLUMN     "originalName" TEXT,
ADD COLUMN     "uploadedAt" TIMESTAMP(3),
ALTER COLUMN "sha256" DROP NOT NULL;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "mobile" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "User_mobile_key" ON "User"("mobile");

-- Same normalised Indian mobile rule as Patient.mobile.
ALTER TABLE "User" ADD CONSTRAINT "User_mobile_fmt" CHECK ("mobile" IS NULL OR "mobile" ~ '^[6-9][0-9]{9}$');
-- A login needs at least one identity.
ALTER TABLE "User" ADD CONSTRAINT "User_identity_chk" CHECK (num_nonnulls("email", "username", "mobile") >= 1);
-- Completed uploads always carry a hash and a real size; pending ones may not.
ALTER TABLE "FileObject" ADD CONSTRAINT "FileObject_uploaded_hash_chk" CHECK ("uploadedAt" IS NULL OR ("sha256" ~ '^[0-9a-f]{64}$' AND "sizeBytes" > 0));
