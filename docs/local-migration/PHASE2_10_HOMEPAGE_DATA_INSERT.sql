\set ON_ERROR_STOP on
\encoding UTF8
\echo 'Phase 2.10: guarded, additive homepage data insertion; do not run without approved owner access.'

SELECT current_database() AS database,
       host(inet_server_addr()) AS server_host,
       inet_server_port() AS server_port,
       current_setting('server_version') AS server_version,
       current_user AS connected_role,
       r.rolsuper AS connected_role_is_superuser
FROM pg_roles r
WHERE r.rolname = current_user;

BEGIN ISOLATION LEVEL SERIALIZABLE;

DO $phase2_10$
DECLARE
  v_page_id CONSTANT text := 'phase2_7_hospital_home_why';
  v_page_key CONSTANT text := 'hospital.home-why';
  v_head_id CONSTANT text := 'phase2_7_home_why_head';
  v_head_key CONSTANT text := 'hospital.home-why.head';
  v_reasons_id CONSTANT text := 'phase2_7_home_why_reasons';
  v_reasons_key CONSTANT text := 'hospital.home-why.reasons';
  v_head_te CONSTANT text := $head_te$నారాయణ ఎందుకు
రోగులు మమ్మల్ని ఎందుకు ఎంచుకుంటారు (నమూనా పాఠ్యం).$head_te$;
  v_head_en CONSTANT text := $head_en$Why Narayana
Why patients choose us (sample text).$head_en$;
  v_reasons_te CONSTANT text := $reasons_te$రోగులు మమ్మల్ని ఎందుకు ఎంచుకుంటారు
పగలూ రాత్రీ తెరిచి ఉంటుంది: అత్యవసర విభాగం, ట్రామా కేర్, ఐసీయూ ఎప్పుడూ మూసివేయరు; మా అంబులెన్స్ ఒక ఫోన్ కాల్ దూరంలో ఉంది.
అనేక విభాగాలు, ఒకే ప్రాంగణం: డాక్టర్లు, స్కాన్లు, ల్యాబ్ పరీక్షలు, ఆపరేషన్ థియేటర్లు, ఫార్మసీ అన్నీ ఒకే చోట; ఆసుపత్రుల మధ్య తిరగాల్సిన అవసరం లేదు.
తెలుగులో వైద్యం: డాక్టర్లు, సిబ్బంది తెలుగులో వివరిస్తారు; ఈ వెబ్‌సైట్, మా ఎస్ఎంఎస్, వాట్సాప్ సందేశాలు కూడా తెలుగులోనే.
మీ పథకం కింద నగదు రహితం: ఆరోగ్యశ్రీ, ఆయుష్మాన్ భారత్, ఈఎస్ఐ, సీజీహెచ్ఎస్, చాలా బీమా సంస్థలు చెల్లుతాయి; పత్రాల పని మా హెల్ప్ డెస్క్ మీతో కలిసి చేస్తుంది.
తక్కువ వేచి ఉండటం: ఆన్‌లైన్‌లో బుక్ చేయండి, ఈరోజు ఓపీడీలో ఏ డాక్టర్లు ఉన్నారో చూడండి, మీ టోకెన్‌ను లైవ్‌గా చూడండి, రిపోర్టులు వాట్సాప్‌లో పొందండి.
వైద్య కళాశాలకు దగ్గరగా: నారాయణ మెడికల్ కాలేజీ పక్కనే, కాబట్టి సీనియర్ డాక్టర్లు, శిక్షణ పొందిన బృందాలు కలిసి పనిచేస్తాయి (నమూనా).$reasons_te$;
  v_reasons_en CONSTANT text := $reasons_en$Why patients choose us
Open day and night: Emergency, trauma care and the ICU never close, and our ambulance is a phone call away.
Many specialities, one campus: Doctors, scans, lab tests, operation theatres and the pharmacy are in one place, so you do not travel between hospitals.
Care in Telugu: Doctors and staff explain in Telugu, and so do this website, our SMS and WhatsApp messages.
Cashless under your scheme: Arogya Sri, Ayushman Bharat, ESI, CGHS and most insurers are accepted; our help desk does the paperwork with you.
Less waiting: Book online, see which doctors are in OPD today, follow your token live and get reports on WhatsApp.
Close to the medical college: Next to Narayana Medical College, so senior doctors and trained teams work together (sample).$reasons_en$;
  v_now CONSTANT timestamp(3) := transaction_timestamp();
  v_is_superuser boolean;
  v_guard_definition text;
  v_rows_inserted integer;
  v_page_count_before bigint;
  v_block_count_before bigint;
  v_page_digest_before text;
  v_block_digest_before text;
  v_page_digest_after text;
  v_block_digest_after text;
BEGIN
  IF current_database() <> 'nmh_dev'
     OR host(inet_server_addr()) IS NULL
     OR host(inet_server_addr()) NOT IN ('127.0.0.1', '::1')
     OR inet_server_port() IS DISTINCT FROM 5432
     OR current_setting('server_version') <> '18.6' THEN
    RAISE EXCEPTION 'Refusing write: expected local nmh_dev on loopback port 5432 with PostgreSQL 18.6';
  END IF;

  SELECT r.rolsuper
  INTO v_is_superuser
  FROM pg_roles r
  WHERE r.rolname = current_user;

  IF COALESCE(v_is_superuser, true)
     OR current_user IN ('postgres', 'nmh_app', 'nmh_jobs')
     OR current_setting('session_replication_role') <> 'origin' THEN
    RAISE EXCEPTION 'Refusing write: current role/session is not an allowed non-superuser owner session';
  END IF;

  IF NOT has_table_privilege(current_user, 'public."Page"', 'INSERT')
     OR NOT has_table_privilege(current_user, 'public."ContentBlock"', 'INSERT') THEN
    RAISE EXCEPTION 'Refusing write: current role lacks required table insert privileges';
  END IF;

  IF to_regprocedure('public.mock_insert_guard()') IS NULL THEN
    RAISE EXCEPTION 'Refusing write: expected mock_insert_guard() function is missing';
  END IF;

  v_guard_definition := lower(pg_get_functiondef('public.mock_insert_guard()'::regprocedure));
  IF position('new.mock is true' IN v_guard_definition) = 0
     OR position('current_user in' IN v_guard_definition) = 0
     OR position('nmh_app' IN v_guard_definition) = 0
     OR position('nmh_jobs' IN v_guard_definition) = 0
     OR position('42501' IN v_guard_definition) = 0 THEN
    RAISE EXCEPTION 'Refusing write: mock_insert_guard() does not match the reviewed role policy';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_trigger t
    WHERE t.tgrelid = 'public."Page"'::regclass
      AND t.tgname = 'Page_mock_insert_guard'
      AND t.tgfoid = 'public.mock_insert_guard()'::regprocedure
      AND t.tgenabled IN ('O', 'A')
      AND NOT t.tgisinternal
  ) OR NOT EXISTS (
    SELECT 1
    FROM pg_trigger t
    WHERE t.tgrelid = 'public."ContentBlock"'::regclass
      AND t.tgname = 'ContentBlock_mock_insert_guard'
      AND t.tgfoid = 'public.mock_insert_guard()'::regprocedure
      AND t.tgenabled IN ('O', 'A')
      AND NOT t.tgisinternal
  ) THEN
    RAISE EXCEPTION 'Refusing write: both active mock_insert_guard triggers are required';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint c
    WHERE c.conrelid = 'public."ContentBlock"'::regclass
      AND c.confrelid = 'public."Page"'::regclass
      AND c.contype = 'f'
      AND c.convalidated
  ) THEN
    RAISE EXCEPTION 'Refusing write: the validated ContentBlock-to-Page foreign key is missing';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_type t
    JOIN pg_enum e ON e.enumtypid = t.oid
    WHERE t.typnamespace = 'public'::regnamespace
      AND t.typname = 'PublishStatus'
      AND e.enumlabel = 'published'
  ) OR NOT EXISTS (
    SELECT 1
    FROM pg_type t
    JOIN pg_enum e ON e.enumtypid = t.oid
    WHERE t.typnamespace = 'public'::regnamespace
      AND t.typname = 'ContentBlockType'
      AND e.enumlabel = 'plain'
  ) OR NOT EXISTS (
    SELECT 1
    FROM pg_type t
    JOIN pg_enum e ON e.enumtypid = t.oid
    WHERE t.typnamespace = 'public'::regnamespace
      AND t.typname = 'ContentBlockType'
      AND e.enumlabel = 'list'
  ) THEN
    RAISE EXCEPTION 'Refusing write: expected publication or content block enum values are missing';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public."Page" p
    WHERE p.id = v_page_id OR p.key = v_page_key
  ) THEN
    RAISE EXCEPTION 'Refusing write: target Page ID or key is already in use';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public."ContentBlock" b
    WHERE b.id IN (v_head_id, v_reasons_id)
       OR b.key IN (v_head_key, v_reasons_key)
  ) THEN
    RAISE EXCEPTION 'Refusing write: target ContentBlock ID or key is already in use';
  END IF;

  SELECT count(*),
         md5(COALESCE(json_agg(to_jsonb(p) ORDER BY p.id)::text, '[]'))
  INTO v_page_count_before, v_page_digest_before
  FROM public."Page" p
  WHERE p.id <> v_page_id AND p.key <> v_page_key;

  SELECT count(*),
         md5(COALESCE(json_agg(to_jsonb(b) ORDER BY b.id)::text, '[]'))
  INTO v_block_count_before, v_block_digest_before
  FROM public."ContentBlock" b
  WHERE b.id NOT IN (v_head_id, v_reasons_id)
    AND b.key NOT IN (v_head_key, v_reasons_key);

  INSERT INTO public."Page"
    ("id", "key", "site", "titleTe", "titleEn", "status", "publishedAt", "mock", "createdAt", "updatedAt")
  VALUES
    (v_page_id, v_page_key, 'hospital', 'నారాయణ ఎందుకు', 'Why Narayana',
     'published'::"PublishStatus", v_now, true, v_now, v_now)
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS v_rows_inserted = ROW_COUNT;
  IF v_rows_inserted <> 1 THEN
    RAISE EXCEPTION 'Expected exactly one new Page row; inserted %', v_rows_inserted;
  END IF;

  INSERT INTO public."ContentBlock"
    ("id", "key", "pageId", "type", "te", "en", "sortOrder", "status", "publishedAt", "mock", "createdAt", "updatedAt")
  VALUES
    (v_head_id, v_head_key, v_page_id, 'plain'::"ContentBlockType",
     v_head_te, v_head_en, 0, 'published'::"PublishStatus", v_now, true, v_now, v_now),
    (v_reasons_id, v_reasons_key, v_page_id, 'list'::"ContentBlockType",
     v_reasons_te, v_reasons_en, 1, 'published'::"PublishStatus", v_now, true, v_now, v_now)
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS v_rows_inserted = ROW_COUNT;
  IF v_rows_inserted <> 2 THEN
    RAISE EXCEPTION 'Expected exactly two new ContentBlock rows; inserted %', v_rows_inserted;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public."Page" p
    WHERE p.id = v_page_id
      AND p.key = v_page_key
      AND p.site = 'hospital'
      AND p."titleTe" = 'నారాయణ ఎందుకు'
      AND p."titleEn" = 'Why Narayana'
      AND p.status = 'published'::"PublishStatus"
      AND p."publishedAt" IS NOT NULL
      AND p.mock IS TRUE
  ) THEN
    RAISE EXCEPTION 'Inserted Page did not match the expected bilingual published mock row';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public."ContentBlock" b
    WHERE b.id = v_head_id
      AND b.key = v_head_key
      AND b."pageId" = v_page_id
      AND b.type = 'plain'::"ContentBlockType"
      AND b.te = v_head_te
      AND b.en = v_head_en
      AND b."sortOrder" = 0
      AND b.status = 'published'::"PublishStatus"
      AND b."publishedAt" IS NOT NULL
      AND b.mock IS TRUE
  ) OR NOT EXISTS (
    SELECT 1
    FROM public."ContentBlock" b
    WHERE b.id = v_reasons_id
      AND b.key = v_reasons_key
      AND b."pageId" = v_page_id
      AND b.type = 'list'::"ContentBlockType"
      AND b.te = v_reasons_te
      AND b.en = v_reasons_en
      AND b."sortOrder" = 1
      AND b.status = 'published'::"PublishStatus"
      AND b."publishedAt" IS NOT NULL
      AND b.mock IS TRUE
  ) THEN
    RAISE EXCEPTION 'Inserted ContentBlock rows did not match the expected bilingual content and Page relationship';
  END IF;

  IF (SELECT count(*) FROM public."Page") <> v_page_count_before + 1
     OR (SELECT count(*) FROM public."ContentBlock") <> v_block_count_before + 2 THEN
    RAISE EXCEPTION 'Unexpected Page or ContentBlock count change';
  END IF;

  SELECT md5(COALESCE(json_agg(to_jsonb(p) ORDER BY p.id)::text, '[]'))
  INTO v_page_digest_after
  FROM public."Page" p
  WHERE p.id <> v_page_id AND p.key <> v_page_key;

  SELECT md5(COALESCE(json_agg(to_jsonb(b) ORDER BY b.id)::text, '[]'))
  INTO v_block_digest_after
  FROM public."ContentBlock" b
  WHERE b.id NOT IN (v_head_id, v_reasons_id)
    AND b.key NOT IN (v_head_key, v_reasons_key);

  IF v_page_digest_after IS DISTINCT FROM v_page_digest_before
     OR v_block_digest_after IS DISTINCT FROM v_block_digest_before THEN
    RAISE EXCEPTION 'Unrelated Page or ContentBlock rows changed; refusing to commit';
  END IF;

  RAISE NOTICE 'Pre-commit checks passed: Page count % -> %, ContentBlock count % -> %',
    v_page_count_before, v_page_count_before + 1,
    v_block_count_before, v_block_count_before + 2;
  RAISE NOTICE 'Unrelated Page and ContentBlock digests are unchanged.';
END
$phase2_10$;

COMMIT;
\echo 'Committed. Inspect the following read-only verification output before reporting success.'

SELECT p.id,
       p.key,
       p.site,
       p."titleTe",
       p."titleEn",
       p.status,
       p.mock,
       p."publishedAt",
       count(b.id) AS related_block_count
FROM public."Page" p
LEFT JOIN public."ContentBlock" b ON b."pageId" = p.id
WHERE p.id = 'phase2_7_hospital_home_why'
  AND p.key = 'hospital.home-why'
GROUP BY p.id, p.key, p.site, p."titleTe", p."titleEn", p.status, p.mock, p."publishedAt";

SELECT b.id,
       b.key,
       b."pageId",
       b.type,
       b.te,
       b.en,
       b."sortOrder",
       b.status,
       b.mock,
       b."publishedAt"
FROM public."ContentBlock" b
WHERE b.id IN ('phase2_7_home_why_head', 'phase2_7_home_why_reasons')
  AND b.key IN ('hospital.home-why.head', 'hospital.home-why.reasons')
ORDER BY b."sortOrder", b.id;

SELECT (SELECT count(*) FROM public."Page") AS page_total,
       (SELECT count(*) FROM public."ContentBlock") AS content_block_total,
       md5(COALESCE((
         SELECT json_agg(to_jsonb(p) ORDER BY p.id)::text
         FROM public."Page" p
         WHERE p.id <> 'phase2_7_hospital_home_why'
           AND p.key <> 'hospital.home-why'
       ), '[]')) AS unrelated_page_digest,
       md5(COALESCE((
         SELECT json_agg(to_jsonb(b) ORDER BY b.id)::text
         FROM public."ContentBlock" b
         WHERE b.id NOT IN ('phase2_7_home_why_head', 'phase2_7_home_why_reasons')
           AND b.key NOT IN ('hospital.home-why.head', 'hospital.home-why.reasons')
       ), '[]')) AS unrelated_content_block_digest;
