\set ON_ERROR_STOP on
\encoding UTF8
\echo '  [SQL] Public settings'
BEGIN;
INSERT INTO "Setting" ("key","value","isPublic","mock","updatedAt")
VALUES
 ('phones.emergency','"108"'::jsonb,true,true,CURRENT_TIMESTAMP),
 ('phones.reception','{"en":"0861-2300000 (sample)","te":"0861-2300000 (నమూనా)"}'::jsonb,true,true,CURRENT_TIMESTAMP),
 ('phones.ambulance','{"en":"0861-2300108 (sample)","te":"0861-2300108 (నమూనా)"}'::jsonb,true,true,CURRENT_TIMESTAMP),
 ('timings.opd','{"en":"Mon-Sat 9 am - 5 pm (sample)","te":"సోమ-శని ఉదయం 9 - సాయంత్రం 5 (నమూనా)"}'::jsonb,true,true,CURRENT_TIMESTAMP),
 ('public.disclaimer','{"en":"All medical and contact details are sample data.","te":"వైద్య మరియు సంప్రదింపు వివరాలన్నీ నమూనా సమాచారం."}'::jsonb,true,true,CURRENT_TIMESTAMP)
ON CONFLICT ("key") DO UPDATE SET "value"=EXCLUDED."value","isPublic"=EXCLUDED."isPublic","updatedAt"=CURRENT_TIMESTAMP
WHERE "Setting"."mock" IS TRUE;

INSERT INTO nmh_seed_summary(category, inserted, updated, skipped)
SELECT 'Public Settings', count(*) FILTER (WHERE mock), count(*) FILTER (WHERE NOT mock), 0
FROM "Setting";
COMMIT;
\echo '  Status: SUCCESS'
