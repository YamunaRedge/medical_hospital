-- M2 review 3: an exchange code remembers the session that requested it, so the exchanged
-- session joins that family and keeps its absolute expiry (no session laundering).
ALTER TABLE "AuthExchangeCode" ADD COLUMN "sourceSessionId" TEXT;
CREATE INDEX "AuthExchangeCode_sourceSessionId_idx" ON "AuthExchangeCode"("sourceSessionId");
-- Codes are 60-second, single-use; any left from before have no source and are refused.
UPDATE "AuthExchangeCode" SET "usedAt" = now() WHERE "usedAt" IS NULL;
