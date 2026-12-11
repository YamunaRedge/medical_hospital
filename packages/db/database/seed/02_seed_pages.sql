\set ON_ERROR_STOP on
\encoding UTF8
\echo '  [SQL] Website pages'
BEGIN;
INSERT INTO "Page" ("id","key","site","titleTe","titleEn","status","publishedAt","mock","updatedAt")
VALUES
 ('seed_page_hospital_about','hospital.about','hospital','నారాయణ హాస్పిటల్ గురించి','About Narayana Hospital','published',CURRENT_TIMESTAMP,true,CURRENT_TIMESTAMP),
 ('seed_page_hospital_insurance','hospital.insurance','hospital','బీమా మరియు నగదు రహిత చికిత్స','Insurance and Cashless Treatment','published',CURRENT_TIMESTAMP,true,CURRENT_TIMESTAMP),
 ('seed_page_hospital_home_why','hospital.home-why','hospital','నారాయణ ఎందుకు','Why Narayana','published',CURRENT_TIMESTAMP,true,CURRENT_TIMESTAMP),
 ('seed_page_college_home','college.home','college','నారాయణ మెడికల్ కాలేజీ','Narayana Medical College','published',CURRENT_TIMESTAMP,true,CURRENT_TIMESTAMP)
ON CONFLICT ("key") DO UPDATE SET "titleTe"=EXCLUDED."titleTe","titleEn"=EXCLUDED."titleEn","status"='published',"publishedAt"=CURRENT_TIMESTAMP,"updatedAt"=CURRENT_TIMESTAMP
WHERE "Page"."mock" IS TRUE;

INSERT INTO "ContentBlock" ("id","key","pageId","type","te","en","sortOrder","status","publishedAt","mock","updatedAt")
SELECT 'seed_block_' || replace(p.key,'.','_'), p.key || '.head',
       p.id,'plain',
       CASE p.key WHEN 'hospital.about' THEN 'నారాయణ హాస్పిటల్ గురించి\nనెల్లూరులో నమూనా బహుళ విభాగాల ఆసుపత్రి'
                  WHEN 'hospital.insurance' THEN 'బీమా మరియు నగదు రహిత చికిత్స\nపథకాలు మరియు బీమా వివరాలు నమూనా'
                  ELSE 'నారాయణ మెడికల్ కాలేజీ\nవిద్య మరియు రోగి సంరక్షణ (నమూనా)' END,
       p."titleEn" || '\nSample institutional information',
       0,'published',CURRENT_TIMESTAMP,true,CURRENT_TIMESTAMP
FROM "Page" p WHERE p.key LIKE '%.%' AND p.mock AND p.key <> 'hospital.home-why'
ON CONFLICT ("key") DO UPDATE SET "te"=EXCLUDED."te","en"=EXCLUDED."en","status"='published',"publishedAt"=CURRENT_TIMESTAMP,"updatedAt"=CURRENT_TIMESTAMP
WHERE "ContentBlock"."mock" IS TRUE;

INSERT INTO "ContentBlock" ("id","key","pageId","type","te","en","sortOrder","status","publishedAt","mock","updatedAt")
SELECT
  'seed_block_hospital_home_why_' || b.suffix,
  'hospital.home-why.' || b.suffix,
  p.id,
  b.type::"ContentBlockType",
  b.te,
  b.en,
  b.sort_order,
  'published',
  CURRENT_TIMESTAMP,
  true,
  CURRENT_TIMESTAMP
FROM "Page" p
CROSS JOIN (VALUES
  ('head','plain',E'నారాయణ ఎందుకు\nరోగులు మమ్మల్ని ఎందుకు ఎంచుకుంటారు (నమూనా పాఠ్యం).',E'Why Narayana\nWhy patients choose us (sample text).',0),
  ('reasons','list',E'రోగులు మమ్మల్ని ఎందుకు ఎంచుకుంటారు\nపగలూ రాత్రీ తెరిచి ఉంటుంది: అత్యవసర విభాగం, ట్రామా కేర్, ఐసీయూ ఎప్పుడూ మూసివేయరు; మా అంబులెన్స్ ఒక ఫోన్ కాల్ దూరంలో ఉంది.\nఅనేక విభాగాలు, ఒకే ప్రాంగణం: డాక్టర్లు, స్కాన్లు, ల్యాబ్ పరీక్షలు, ఆపరేషన్ థియేటర్లు, ఫార్మసీ అన్నీ ఒకే చోట; ఆసుపత్రుల మధ్య తిరగాల్సిన అవసరం లేదు.\nతెలుగులో వైద్యం: డాక్టర్లు, సిబ్బంది తెలుగులో వివరిస్తారు; ఈ వెబ్‌సైట్, మా ఎస్ఎంఎస్, వాట్సాప్ సందేశాలు కూడా తెలుగులోనే.\nమీ పథకం కింద నగదు రహితం: ఆరోగ్యశ్రీ, ఆయుష్మాన్ భారత్, ఈఎస్ఐ, సీజీహెచ్ఎస్, చాలా బీమా సంస్థలు చెల్లుతాయి; పత్రాల పని మా హెల్ప్ డెస్క్ మీతో కలిసి చేస్తుంది.\nతక్కువ వేచి ఉండటం: ఆన్‌లైన్‌లో బుక్ చేయండి, ఈరోజు ఓపీడీలో ఏ డాక్టర్లు ఉన్నారో చూడండి, మీ టోకెన్‌ను లైవ్‌గా చూడండి, రిపోర్టులు వాట్సాప్‌లో పొందండి.\nవైద్య కళాశాలకు దగ్గరగా: నారాయణ మెడికల్ కాలేజీ పక్కనే, కాబట్టి సీనియర్ డాక్టర్లు, శిక్షణ పొందిన బృందాలు కలిసి పనిచేస్తాయి (నమూనా).',
   E'Why patients choose us\nOpen day and night: Emergency, trauma care and the ICU never close, and our ambulance is a phone call away.\nMany specialities, one campus: Doctors, scans, lab tests, operation theatres and the pharmacy are in one place, so you do not travel between hospitals.\nCare in Telugu: Doctors and staff explain in Telugu, and so do this website, our SMS and WhatsApp messages.\nCashless under your scheme: Arogya Sri, Ayushman Bharat, ESI, CGHS and most insurers are accepted; our help desk does the paperwork with you.\nLess waiting: Book online, see which doctors are in OPD today, follow your token live and get reports on WhatsApp.\nClose to the medical college: Next to Narayana Medical College, so senior doctors and trained teams work together (sample).',
   1)
) AS b(suffix,type,te,en,sort_order)
WHERE p.key='hospital.home-why' AND p.mock IS TRUE
ON CONFLICT ("key") DO UPDATE SET "pageId"=EXCLUDED."pageId","type"=EXCLUDED."type","te"=EXCLUDED."te","en"=EXCLUDED."en","sortOrder"=EXCLUDED."sortOrder","status"='published',"publishedAt"=CURRENT_TIMESTAMP,"updatedAt"=CURRENT_TIMESTAMP
WHERE "ContentBlock"."mock" IS TRUE;

INSERT INTO nmh_seed_summary(category, inserted, updated, skipped)
SELECT 'Website Pages', (SELECT count(*) FROM "Page" WHERE mock),(SELECT count(*) FROM "ContentBlock" WHERE mock),0;
COMMIT;
\echo '  Status: SUCCESS'
