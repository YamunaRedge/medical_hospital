\set ON_ERROR_STOP on
\encoding UTF8
\echo '  [SQL] Hospital services, tests, packages and medicines'
BEGIN;
INSERT INTO "ServiceCategory" ("id","slug","nameTe","nameEn","sortOrder","mock")
SELECT 'seed_service_category_'||g,'category-'||g,s.nameTe,s.nameEn,g-1,true
FROM (VALUES
  (1,'సంప్రదింపులు','Consultations'),
  (2,'తదుపరి సంప్రదింపులు','Follow-up consultations'),
  (3,'నిర్ధారణ సేవలు','Diagnostic services'),
  (4,'సంరక్షణ ప్రణాళికలు','Care planning'),
  (5,'ప్రక్రియల సంప్రదింపులు','Procedure consultations'),
  (6,'రోగి విద్య','Patient education')
) s(g,nameTe,nameEn)
ON CONFLICT ("slug") DO UPDATE SET "nameTe"=EXCLUDED."nameTe","nameEn"=EXCLUDED."nameEn"
WHERE "ServiceCategory"."mock" IS TRUE;

INSERT INTO "Service" ("id","slug","categoryId","departmentId","nameTe","nameEn","summaryTe","summaryEn","priceMinPaise","priceMaxPaise","featured","sortOrder","status","publishedAt","mock","updatedAt")
SELECT 'seed_service_'||lpad(g::text,3,'0'),
       'service-'||lpad(g::text,3,'0'),
       cat.id,dept.id,
       dept."nameTe"||': '||label.nameTe,dept."nameEn"||' '||label.nameEn,
       'డెమో కేటలాగ్ సమాచారం మాత్రమే; అందుబాటు మరియు ధరలను ఆసుపత్రి ధృవీకరించాలి.',
       'Demonstration catalogue only; the hospital must confirm availability and charges.',
       50000+(g%20)*10000,150000+(g%30)*10000,g<=12,g-1,'published',CURRENT_TIMESTAMP,true,CURRENT_TIMESTAMP
FROM generate_series(1,120) g
CROSS JOIN LATERAL (SELECT ((g-1)%25)+1 departmentNumber,((g-1)%6)+1 categoryNumber) indexes
JOIN "Department" dept ON dept.slug=(ARRAY[
  'cardiology','neurology','orthopaedics','obstetrics-gynaecology','paediatrics',
  'general-medicine','general-surgery','ent','ophthalmology','dermatology',
  'pulmonology','gastroenterology','nephrology','urology','oncology',
  'endocrinology','psychiatry','dental','plastic-surgery','anaesthesiology',
  'radiology','emergency-medicine','physiotherapy','blood-bank','palliative-care'
])[indexes.departmentNumber]
JOIN "ServiceCategory" cat ON cat.slug='category-'||indexes.categoryNumber
CROSS JOIN LATERAL (
  SELECT (ARRAY[
    'సంప్రదింపు','తదుపరి సంప్రదింపు','నిర్ధారణ సమీక్ష',
    'సంరక్షణ ప్రణాళిక','ప్రక్రియల సంప్రదింపు','రోగి విద్యా సమావేశం'
  ])[indexes.categoryNumber] nameTe,
  (ARRAY[
    'consultation','follow-up consultation','diagnostic review',
    'care-planning consultation','procedure consultation','patient education session'
  ])[indexes.categoryNumber] nameEn
) label
ON CONFLICT ("slug") DO UPDATE SET
  "nameTe"=EXCLUDED."nameTe","nameEn"=EXCLUDED."nameEn",
  "summaryTe"=EXCLUDED."summaryTe","summaryEn"=EXCLUDED."summaryEn",
  "priceMinPaise"=EXCLUDED."priceMinPaise","priceMaxPaise"=EXCLUDED."priceMaxPaise",
  "status"='published',"publishedAt"=CURRENT_TIMESTAMP,"updatedAt"=CURRENT_TIMESTAMP
WHERE "Service"."mock" IS TRUE;

INSERT INTO "ServiceDoctor" ("serviceId","doctorId")
SELECT s.id,d.id
FROM "Service" s
JOIN LATERAL (
  SELECT doctor.id
  FROM "DoctorDepartment" link
  JOIN "Doctor" doctor ON doctor.id=link."doctorId"
  WHERE link."departmentId"=s."departmentId" AND doctor.mock
  ORDER BY doctor."sortOrder"
  LIMIT 2
) d ON true
WHERE s.mock
ON CONFLICT ("serviceId","doctorId") DO NOTHING;

INSERT INTO "LabCategory" ("id","slug","nameTe","nameEn","sortOrder","mock")
SELECT 'seed_lab_category_'||g,'lab-category-'||g,s.nameTe,s.nameEn,g-1,true
FROM (VALUES
  (1,'రక్త పరీక్షలు','Blood tests'),
  (2,'బయోకెమిస్ట్రీ','Biochemistry'),
  (3,'హార్మోన్ పరీక్షలు','Hormones'),
  (4,'సంక్రమణ పరీక్షలు','Infection testing'),
  (5,'మూత్రం మరియు మలం','Urine and stool'),
  (6,'ఇమేజింగ్','Imaging'),
  (7,'గుండె పరీక్షలు','Cardiac testing'),
  (8,'ఇమ్యునాలజీ','Immunology'),
  (9,'విటమిన్లు మరియు ఖనిజాలు','Vitamins and minerals'),
  (10,'మూత్రపిండ పరీక్షలు','Kidney testing'),
  (11,'కాలేయ పరీక్షలు','Liver testing'),
  (12,'థైరాయిడ్ పరీక్షలు','Thyroid testing')
) s(g,nameTe,nameEn)
ON CONFLICT ("slug") DO UPDATE SET "nameTe"=EXCLUDED."nameTe","nameEn"=EXCLUDED."nameEn"
WHERE "LabCategory"."mock" IS TRUE;

INSERT INTO "LabTest" ("id","code","slug","categoryId","nameTe","nameEn","synonyms","sampleTypeTe","sampleTypeEn","turnaroundHours","pricePaise","status","publishedAt","mock","updatedAt")
WITH analytes(category,names) AS (
  VALUES
  ('lab-category-1',ARRAY['ESR','Platelet count','Peripheral smear','Reticulocyte count','Blood group and Rh','Prothrombin time (PT/INR)','aPTT','D-dimer','Ferritin','Serum iron','TIBC','Vitamin B12','Folic acid','Haemoglobin electrophoresis','G6PD','Sickling test']::text[]),
  ('lab-category-2',ARRAY['Fasting blood sugar','Post-prandial blood sugar','Random blood sugar','HbA1c','Lipid profile','Liver function test','Kidney function test','Serum creatinine','Blood urea','Uric acid','Serum electrolytes','Serum calcium','Serum phosphorus','Serum magnesium','Total protein','Albumin','Bilirubin (total and direct)','SGOT (AST)','SGPT (ALT)','Alkaline phosphatase','GGT','Amylase','Lipase','LDH','CPK','Vitamin D (25-OH)']::text[]),
  ('lab-category-3',ARRAY['TSH','Free T3','Free T4','Thyroid profile','Prolactin','LH','FSH','Testosterone','Oestradiol','Progesterone','Beta hCG','Cortisol','Insulin (fasting)','PTH','AMH']::text[]),
  ('lab-category-4',ARRAY['Dengue NS1 antigen','Dengue IgM/IgG','Malaria antigen','Widal','Typhidot','HIV 1 and 2','HBsAg','Anti-HCV','VDRL','CRP','ASO titre','Procalcitonin','Blood culture','Urine culture','Sputum AFB','COVID-19 RT-PCR','Leptospira IgM','Scrub typhus IgM','Chikungunya IgM']::text[]),
  ('lab-category-5',ARRAY['Urine routine','Urine microalbumin','24-hour urine protein','Urine pregnancy test','Stool routine','Stool occult blood','Urine sugar','Urine ketones']::text[]),
  ('lab-category-6',ARRAY['Chest X-ray','Abdomen ultrasound','Pelvis ultrasound','Obstetric scan','CT brain','CT abdomen','MRI brain','MRI spine','Mammogram','DEXA scan','Thyroid ultrasound','Carotid Doppler']::text[]),
  ('lab-category-7',ARRAY['ECG','2D Echo','TMT','Troponin I','NT-proBNP','Holter (24 h)','Lipoprotein(a)','Homocysteine']::text[]),
  ('lab-category-8',ARRAY['RA factor','Anti-CCP','ANA','Anti-dsDNA','HLA-B27','IgE total','C3 and C4','Allergy panel']::text[])
),
base_tests AS (
  SELECT n.name,a.category
  FROM analytes a
  CROSS JOIN LATERAL unnest(a.names) n(name)
  UNION ALL
  SELECT x.modality||' '||x.body,'lab-category-6'
  FROM (VALUES
    ('X-ray','skull'),('X-ray','cervical spine'),('X-ray','lumbar spine'),('X-ray','dorsal spine'),
    ('X-ray','pelvis'),('X-ray','knee'),('X-ray','shoulder'),('X-ray','hand'),('X-ray','foot'),
    ('X-ray','ankle'),('X-ray','elbow'),('X-ray','wrist'),('X-ray','hip'),('X-ray','abdomen'),('X-ray','PNS (sinuses)'),
    ('Ultrasound','KUB'),('Ultrasound','breast'),('Ultrasound','scrotum'),('Ultrasound','neck'),
    ('Ultrasound','soft tissue'),('Ultrasound','transvaginal'),('Ultrasound','follicular study'),
    ('CT','chest'),('CT','PNS'),('CT','spine'),('CT','KUB'),('CT','angiography'),('CT','neck'),('CT','temporal bone'),
    ('MRI','cervical spine'),('MRI','lumbar spine'),('MRI','knee'),('MRI','shoulder'),
    ('MRI','abdomen'),('MRI','pelvis'),('MRI','angiography')
  ) x(modality,body)
),
numbered_base AS (
  SELECT row_number() OVER (ORDER BY category,name)::int AS sequence,name,category
  FROM base_tests
),
test_rows AS (
  SELECT sequence AS record_number,name,category,
         CASE WHEN category='lab-category-6' THEN 4 ELSE 6 END AS turnaround_hours
  FROM numbered_base
  UNION ALL
  SELECT 148+row_number() OVER (ORDER BY sequence)::int,
         name||' (STAT, 2 hours)',category,2
  FROM numbered_base WHERE category<>'lab-category-6'
  UNION ALL
  SELECT 248+row_number() OVER (ORDER BY sequence)::int,
         name||' (priority, 4 hours)',category,4
  FROM numbered_base WHERE category<>'lab-category-6' AND sequence<=52
)
SELECT 'seed_lab_test_'||lpad(t.record_number::text,3,'0'),
       'MOCK-T'||lpad(t.record_number::text,3,'0'),
       'mock-test-'||lpad(t.record_number::text,3,'0'),
       c.id,t.name||' - '||c."nameTe",t.name,
       ARRAY['MOCK']::text[],
       CASE t.category WHEN 'lab-category-5' THEN 'మూత్రం లేదా మలం' WHEN 'lab-category-6' THEN 'నమూనా అవసరం లేదు' ELSE 'రక్త నమూనా' END,
       CASE t.category WHEN 'lab-category-5' THEN 'Urine or stool' WHEN 'lab-category-6' THEN 'No sample required' WHEN 'lab-category-4' THEN 'Blood or swab' ELSE 'Blood sample' END,
       t.turnaround_hours,
       CASE WHEN t.category='lab-category-6' THEN 150000+(t.record_number%50)*10000 ELSE 15000+(t.record_number%50)*1000 END,
       'published',CURRENT_TIMESTAMP,true,CURRENT_TIMESTAMP
FROM test_rows t
JOIN "LabCategory" c ON c.slug=t.category
ON CONFLICT ("slug") DO UPDATE SET
  "categoryId"=EXCLUDED."categoryId","nameTe"=EXCLUDED."nameTe","nameEn"=EXCLUDED."nameEn",
  "synonyms"=EXCLUDED."synonyms","sampleTypeTe"=EXCLUDED."sampleTypeTe",
  "sampleTypeEn"=EXCLUDED."sampleTypeEn","turnaroundHours"=EXCLUDED."turnaroundHours",
  "pricePaise"=EXCLUDED."pricePaise","status"='published',
  "publishedAt"=CURRENT_TIMESTAMP,"updatedAt"=CURRENT_TIMESTAMP
WHERE "LabTest"."mock" IS TRUE;

WITH package_templates(seq,nameTe,nameEn,purposeKey) AS (
  VALUES
  (1,'ప్రాథమిక ఆరోగ్య పరీక్ష','Basic Health Screening','general'),
  (2,'సమగ్ర ఆరోగ్య పరీక్ష','Comprehensive Health Checkup','general'),
  (3,'ఎగ్జిక్యూటివ్ ఆరోగ్య పరీక్ష','Executive Health Checkup','general'),
  (4,'వృద్ధుల ఆరోగ్య ప్యాకేజీ','Senior Citizen Health Package','senior'),
  (5,'గుండె ఆరోగ్య పరీక్ష','Cardiac Health Screening','heart'),
  (6,'మధుమేహ ఆరోగ్య అంచనా','Diabetes Health Assessment','diabetes'),
  (7,'మహిళల ఆరోగ్య ప్యాకేజీ','Women''s Wellness Package','women'),
  (8,'థైరాయిడ్ ఆరోగ్య అంచనా','Thyroid Health Assessment','general'),
  (9,'మూత్రపిండ ఆరోగ్య పరీక్ష','Kidney Health Screening','senior'),
  (10,'కాలేయ ఆరోగ్య అంచనా','Liver Health Assessment','general'),
  (11,'విటమిన్ ప్రొఫైల్','Vitamin Profile','general'),
  (12,'జ్వర పరీక్షల ప్యాకేజీ','Fever Assessment Panel','general'),
  (13,'శస్త్రచికిత్సకు ముందు ఆరోగ్య అంచనా','Pre-operative Health Assessment','general'),
  (14,'ప్రసవపూర్వ సంరక్షణ అంచనా','Antenatal Care Assessment','women'),
  (15,'పిల్లల ఆరోగ్య అంచనా','Child Health Assessment','general'),
  (16,'ఎముకల ఆరోగ్య పరీక్ష','Bone Health Screening','senior'),
  (17,'పురుషుల ఆరోగ్య పరీక్ష','Men''s Wellness Screening','general'),
  (18,'నివారణ ఆరోగ్య పరీక్ష','Preventive Health Checkup','general'),
  (19,'జీవనశైలి ఆరోగ్య అంచనా','Lifestyle Health Assessment','general'),
  (20,'ఉద్యోగుల ఆరోగ్య పరీక్ష','Employee Health Screening','general')
),
package_rows AS (
  SELECT g,
         t.nameTe||CASE WHEN g>20 THEN ' - డెమో వేరియంట్ 02' ELSE '' END AS nameTe,
         t.nameEn||CASE WHEN g>20 THEN ' (Demo variant 02)' ELSE '' END AS nameEn,
         t.purposeKey
  FROM generate_series(1,40) g
  JOIN package_templates t ON t.seq=((g-1)%20)+1
)
INSERT INTO "Package" ("id","slug","nameTe","nameEn","purposeKey","summaryTe","summaryEn","pricePaise","mrpPaise","fastingHours","reportHours","featured","sortOrder","status","publishedAt","mock","updatedAt")
SELECT 'seed_package_'||lpad(g::text,2,'0'),'mock-package-'||lpad(g::text,2,'0'),
       nameTe,nameEn,purposeKey,
       'డెమో ప్యాకేజీ; పరీక్షల జాబితా, ధర మరియు అర్హతలను ఆసుపత్రి ధృవీకరించాలి.',
       'Demonstration package only; the hospital must confirm included tests, price and eligibility.',
       250000+(g%20)*25000,300000+(g%20)*25000,NULL,NULL,g<=4,g-1,'published',CURRENT_TIMESTAMP,true,CURRENT_TIMESTAMP
FROM package_rows
ON CONFLICT ("slug") DO UPDATE SET
  "nameTe"=EXCLUDED."nameTe","nameEn"=EXCLUDED."nameEn",
  "purposeKey"=EXCLUDED."purposeKey","summaryTe"=EXCLUDED."summaryTe","summaryEn"=EXCLUDED."summaryEn",
  "pricePaise"=EXCLUDED."pricePaise","mrpPaise"=EXCLUDED."mrpPaise",
  "fastingHours"=NULL,"reportHours"=NULL,"status"='published',
  "publishedAt"=CURRENT_TIMESTAMP,"updatedAt"=CURRENT_TIMESTAMP
WHERE "Package"."mock" IS TRUE;

INSERT INTO "PackageDepartment" ("packageId","departmentId")
SELECT p.id,d.id
FROM "Package" p
CROSS JOIN LATERAL (
  SELECT id FROM "Department"
  WHERE slug=CASE p."purposeKey"
    WHEN 'heart' THEN 'cardiology'
    WHEN 'women' THEN 'obstetrics-gynaecology'
    WHEN 'diabetes' THEN 'general-medicine'
    WHEN 'senior' THEN 'general-medicine'
    ELSE 'general-medicine'
  END
  LIMIT 1
) d
WHERE p.mock
ON CONFLICT ("packageId","departmentId") DO NOTHING;

INSERT INTO "PackageItem" ("id","packageId","labTestId","groupTe","groupEn","labelTe","labelEn","sortOrder")
SELECT 'seed_package_item_'||lpad((((substring(p.id from '[0-9]+$'))::int-1)*8+i.item)::text,3,'0'),
       p.id,
       CASE WHEN i.item=1 THEN NULL ELSE t.id END,
       CASE WHEN i.item=1 THEN 'సేవలు' ELSE c."nameTe" END,
       CASE WHEN i.item=1 THEN 'Services' ELSE c."nameEn" END,
       CASE WHEN i.item=1 THEN 'వైద్య సంప్రదింపు (డెమో అంశం)' ELSE NULL END,
       CASE WHEN i.item=1 THEN 'Physician consultation (demo item)' ELSE NULL END,
       i.item-1
FROM "Package" p
CROSS JOIN generate_series(1,8) i(item)
JOIN LATERAL (
  SELECT test.id,category."nameTe",category."nameEn"
  FROM "LabTest" test
  JOIN "LabCategory" category ON category.id=test."categoryId"
  WHERE test.mock
    AND category.slug=CASE p."purposeKey"
      WHEN 'heart' THEN 'lab-category-7'
      WHEN 'women' THEN 'lab-category-3'
      WHEN 'senior' THEN 'lab-category-1'
      ELSE 'lab-category-2'
    END
  ORDER BY test.slug
  OFFSET ((p."sortOrder"+GREATEST(i.item-2,0))%CASE p."purposeKey"
    WHEN 'heart' THEN 8
    WHEN 'women' THEN 15
    WHEN 'senior' THEN 16
    ELSE 25
  END)
  LIMIT 1
) t ON true
JOIN "LabTest" test ON test.id=t.id
JOIN "LabCategory" c ON c.id=test."categoryId"
WHERE p.mock
ON CONFLICT ("id") DO NOTHING;

WITH medicine_catalog(seq,generic_name,strength,form,rx_required) AS (
  VALUES
  (1,'Paracetamol','500 mg','tablet',false),
  (2,'Ibuprofen','400 mg','tablet',false),
  (3,'Amoxicillin','500 mg','capsule',true),
  (4,'Azithromycin','500 mg','tablet',true),
  (5,'Cefixime','200 mg','tablet',true),
  (6,'Ciprofloxacin','500 mg','tablet',true),
  (7,'Metformin','500 mg','tablet',true),
  (8,'Glimepiride','1 mg','tablet',true),
  (9,'Atorvastatin','10 mg','tablet',true),
  (10,'Amlodipine','5 mg','tablet',true),
  (11,'Telmisartan','40 mg','tablet',true),
  (12,'Losartan','50 mg','tablet',true),
  (13,'Pantoprazole','40 mg','tablet',true),
  (14,'Omeprazole','20 mg','capsule',true),
  (15,'Cetirizine','10 mg','tablet',false),
  (16,'Levocetirizine','5 mg','tablet',false),
  (17,'Montelukast','10 mg','tablet',true),
  (18,'Salbutamol','100 mcg','inhaler',true),
  (19,'Budesonide','200 mcg','inhaler',true),
  (20,'Levothyroxine','50 mcg','tablet',true),
  (21,'Aspirin','75 mg','tablet',false),
  (22,'Clopidogrel','75 mg','tablet',true),
  (23,'Ondansetron','4 mg','tablet',true),
  (24,'Domperidone','10 mg','tablet',true),
  (25,'Diclofenac','50 mg','tablet',true),
  (26,'Vitamin D3','60000 IU','capsule',false),
  (27,'Calcium carbonate','500 mg','tablet',false),
  (28,'Iron and folic acid','100 mg','tablet',false),
  (29,'Oral rehydration salts','21 g','sachet',false),
  (30,'Dextromethorphan','100 ml','syrup',false),
  (31,'Paracetamol (paediatric)','120 mg/5 ml','syrup',false),
  (32,'Clotrimazole','1%','ointment',false),
  (33,'Mupirocin','2%','ointment',true),
  (34,'Ciprofloxacin (ophthalmic)','0.3%','drops',true),
  (35,'Insulin (regular)','40 IU/ml','injection',true),
  (36,'Ceftriaxone','1 g','injection',true),
  (37,'Enoxaparin','40 mg','injection',true),
  (38,'Metoprolol','25 mg','tablet',true),
  (39,'Furosemide','40 mg','tablet',true),
  (40,'Spironolactone','25 mg','tablet',true),
  (41,'Prednisolone','5 mg','tablet',true),
  (42,'Methylcobalamin','1500 mcg','tablet',false),
  (43,'Multivitamin','standard','tablet',false),
  (44,'Albendazole','400 mg','tablet',false),
  (45,'Doxycycline','100 mg','capsule',true),
  (46,'Fluconazole','150 mg','tablet',true),
  (47,'Tramadol','50 mg','tablet',true),
  (48,'Sitagliptin','50 mg','tablet',true)
),
generated AS (
  SELECT g,m.generic_name,m.strength,m.form,m.rx_required
  FROM generate_series(1,600) g
  JOIN medicine_catalog m ON m.seq=((g-1)%48)+1
)
INSERT INTO "Medicine" ("id","sku","slug","genericName","brandName","brandNameTe","strength","form","packSize","rxRequired","hsnCode","gstRateBp","mrpPaise","reorderLevel","descriptionTe","descriptionEn","status","publishedAt","mock","updatedAt")
SELECT 'seed_medicine_'||lpad(g::text,3,'0'),
       'MOCK-M'||lpad(g::text,3,'0'),'mock-medicine-'||lpad(g::text,3,'0'),
       generic_name,'Nellore Demo Brand '||lpad(g::text,3,'0'),'నెల్లూరు డెమో బ్రాండ్ '||lpad(g::text,3,'0'),
       strength,form::"MedicineForm",CASE WHEN form IN ('tablet','capsule') THEN '10 units' ELSE 'MOCK pack' END,
       rx_required,'3004',1200,10000+(g%200)*100,20,
       'డెమో మందుల జాబితా మాత్రమే; తయారీదారు, ధర మరియు నియంత్రణ వివరాలు ధృవీకరించాలి.',
       'Demonstration catalogue only; manufacturer, pricing and regulatory details are unverified.',
       'published',CURRENT_TIMESTAMP,true,CURRENT_TIMESTAMP
FROM generated
ON CONFLICT ("slug") DO UPDATE SET
  "genericName"=EXCLUDED."genericName","brandName"=EXCLUDED."brandName",
  "brandNameTe"=EXCLUDED."brandNameTe","strength"=EXCLUDED."strength",
  "form"=EXCLUDED."form","packSize"=EXCLUDED."packSize","rxRequired"=EXCLUDED."rxRequired",
  "mrpPaise"=EXCLUDED."mrpPaise","descriptionTe"=EXCLUDED."descriptionTe",
  "descriptionEn"=EXCLUDED."descriptionEn","status"='published',
  "publishedAt"=CURRENT_TIMESTAMP,"updatedAt"=CURRENT_TIMESTAMP
WHERE "Medicine"."mock" IS TRUE;

INSERT INTO "StockBatch" ("id","medicineId","batchNo","expiryDate","qty","costPaise","mrpPaise","mock")
SELECT 'seed_batch_'||lpad(g::text,3,'0'),m.id,'MOCK-B'||lpad(g::text,3,'0'),(CURRENT_DATE+INTERVAL '365 days')::date,(50+(g%200)),((10000+(g%200)*100)*7)/10,10000+(g%200)*100,true
FROM generate_series(1,600) g
JOIN "Medicine" m ON m.id='seed_medicine_'||lpad(g::text,3,'0')
ON CONFLICT ("medicineId","batchNo") DO UPDATE SET "qty"=EXCLUDED."qty"
WHERE "StockBatch"."mock" IS TRUE;

INSERT INTO "Scheme" ("id","slug","kind","nameTe","nameEn","summaryTe","summaryEn","mock","updatedAt")
SELECT 'seed_scheme_'||lpad(g::text,2,'0'),'mock-scheme-'||lpad(g::text,2,'0'),
       (CASE g%3 WHEN 0 THEN 'government' ELSE 'insurance' END)::"SchemeKind",
       'ఎన్‌ఎంహెచ్ డెమో ఆరోగ్య పథకం '||g,'NMH Demonstration Health Scheme '||g,
       'డెమో సమాచారం మాత్రమే; అర్హత మరియు ప్రయోజనాలు ధృవీకరించబడలేదు.',
       'Demonstration only; eligibility and benefits are not verified.',true,CURRENT_TIMESTAMP
FROM generate_series(1,20) g
ON CONFLICT ("slug") DO UPDATE SET
  "nameTe"=EXCLUDED."nameTe","nameEn"=EXCLUDED."nameEn",
  "summaryTe"=EXCLUDED."summaryTe","summaryEn"=EXCLUDED."summaryEn",
  "updatedAt"=CURRENT_TIMESTAMP
WHERE "Scheme"."mock" IS TRUE;

INSERT INTO "Insurer" ("id","slug","nameTe","nameEn","cashless","sortOrder","status","publishedAt","mock","updatedAt")
SELECT 'seed_insurer_'||lpad(g::text,2,'0'),'mock-insurer-'||lpad(g::text,2,'0'),n.nameTe,n.nameEn,
       false,g-1,'published',CURRENT_TIMESTAMP,true,CURRENT_TIMESTAMP
FROM (VALUES
  (1,'ನೆಲ್ಲూరు మ్యూచువల్ హెల్త్ అస్యూరెన్స్ (డెమో)','Nellore Mutual Health Assurance (Demo)'),
  (2,'సంపూర్ణ మెడికల్ కవర్ (డెమో)','Sampoorna Medical Cover (Demo)'),
  (3,'విస్తారా షీల్డ్ హెల్త్ ఇన్సూరెన్స్ (డెమో)','Vistara Shield Health Insurance (Demo)'),
  (4,'సంజీవని కేర్ అస్యూరెన్స్ (డెమో)','Sanjeevani Care Assurance (Demo)'),
  (5,'ఆరోహణ్ హెల్త్ ప్రొటెక్షన్ (డెమో)','Aarohan Health Protection (Demo)'),
  (6,'పినాకిల్ మెడికల్ అస్యూరెన్స్ (డెమో)','Pinnacle Medical Assurance (Demo)'),
  (7,'డెక్కన్ వెల్‌బీయింగ్ కవర్ (డెమో)','Deccan Wellbeing Cover (Demo)'),
  (8,'స్వాస్థ్య సెక్యూర్ హెల్త్ (డెమో)','Swasthya Secure Health (Demo)'),
  (9,'ఎవర్‌గ్రీన్ మెడికల్ కవర్ (డెమో)','Evergreen Medical Cover (Demo)'),
  (10,'సుదర్శన్ హెల్త్ అస్యూరెన్స్ (డెమో)','Sudarshan Health Assurance (Demo)')
) n(g,nameTe,nameEn)
ON CONFLICT ("slug") DO UPDATE SET
  "nameTe"=EXCLUDED."nameTe","nameEn"=EXCLUDED."nameEn",
  "cashless"=false,"status"='published',"publishedAt"=CURRENT_TIMESTAMP,
  "updatedAt"=CURRENT_TIMESTAMP
WHERE "Insurer"."mock" IS TRUE;

INSERT INTO nmh_seed_summary(category, inserted, updated, skipped)
SELECT 'Hospital Data',
 (SELECT count(*) FROM "Service" WHERE mock)+(SELECT count(*) FROM "LabTest" WHERE mock)+(SELECT count(*) FROM "Package" WHERE mock)+(SELECT count(*) FROM "Medicine" WHERE mock)+(SELECT count(*) FROM "Scheme" WHERE mock)+(SELECT count(*) FROM "Insurer" WHERE mock),
 0,0;
COMMIT;
\echo '  Status: SUCCESS'
