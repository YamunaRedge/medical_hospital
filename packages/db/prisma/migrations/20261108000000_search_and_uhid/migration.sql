-- M3: patient UHID sequence and full-text search indexes.

-- UHID = NMH-<year of registration>-<6-digit sequence>. One sequence for all years keeps numbers
-- unique without a lock; 999,999 registrations fit the format (ASSUMPTIONS.md).
CREATE SEQUENCE IF NOT EXISTS "patient_uhid_seq" START 1 MINVALUE 1 MAXVALUE 999999 NO CYCLE;
GRANT USAGE, SELECT ON SEQUENCE "patient_uhid_seq" TO nmh_app_role;

-- Full-text search: 'simple' configuration (no stemming), so Telugu and English words both
-- tokenise on whitespace. Expression indexes; the search query uses the same expressions.
CREATE INDEX "Department_fts_idx" ON "Department" USING GIN (
  to_tsvector('simple', coalesce("nameEn", '') || ' ' || coalesce("nameTe", '') || ' ' || coalesce("summaryEn", '') || ' ' || coalesce("summaryTe", ''))
);
CREATE INDEX "Doctor_fts_idx" ON "Doctor" USING GIN (
  to_tsvector('simple', coalesce("nameEn", '') || ' ' || coalesce("nameTe", '') || ' ' || coalesce("designationEn", '') || ' ' || coalesce("designationTe", '') || ' ' || coalesce("qualificationsEn", ''))
);
CREATE INDEX "Service_fts_idx" ON "Service" USING GIN (
  to_tsvector('simple', coalesce("nameEn", '') || ' ' || coalesce("nameTe", '') || ' ' || coalesce("summaryEn", '') || ' ' || coalesce("summaryTe", ''))
);
CREATE INDEX "LabTest_fts_idx" ON "LabTest" USING GIN (
  to_tsvector('simple', coalesce("nameEn", '') || ' ' || coalesce("nameTe", '') || ' ' || coalesce("code", ''))
);
CREATE INDEX "Faq_fts_idx" ON "Faq" USING GIN (
  to_tsvector('simple', coalesce("questionEn", '') || ' ' || coalesce("questionTe", '') || ' ' || coalesce("answerEn", '') || ' ' || coalesce("answerTe", ''))
);