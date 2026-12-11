-- M2 review: sessions descended from one sign-in (refresh rotation, SSO) share a family id,
-- so reuse detection and expiry apply to the whole family, including SSO-made sessions.
ALTER TABLE "Session" ADD COLUMN "familyId" TEXT;
CREATE INDEX "Session_familyId_idx" ON "Session"("familyId");
-- Existing sessions are their own family.
UPDATE "Session" SET "familyId" = "id" WHERE "familyId" IS NULL;
