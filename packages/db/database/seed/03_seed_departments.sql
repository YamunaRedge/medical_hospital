\set ON_ERROR_STOP on
\encoding UTF8
\echo '  [SQL] Departments and doctors'
BEGIN;
INSERT INTO "Department" ("id","slug","nameTe","nameEn","summaryTe","summaryEn","categoryKey","featured","sortOrder","status","publishedAt","mock","updatedAt")
SELECT 'seed_dept_' || lpad(g::text,2,'0'),
       s.slug,s.te,s.en,s.summaryTe,s.summaryEn,s.category, g <= 12, g-1,'published',CURRENT_TIMESTAMP,true,CURRENT_TIMESTAMP
FROM generate_series(1,25) g
CROSS JOIN LATERAL (SELECT
  names.slug,names.te,names.en,
  names.te||' విభాగం: డెమో కేటలాగ్ సమాచారం మాత్రమే; సేవలు, సమయాలు మరియు ధరలను ఆసుపత్రి ధృవీకరించాలి.' summaryTe,
  names.en||' service: demonstration catalogue only; the hospital must confirm services, schedules and fees.' summaryEn,
  CASE WHEN g IN (21,22,24) THEN 'diagnostic' ELSE 'clinical' END category
  FROM (SELECT
    CASE g WHEN 1 THEN 'cardiology' WHEN 2 THEN 'neurology' WHEN 3 THEN 'orthopaedics' WHEN 4 THEN 'obstetrics-gynaecology' WHEN 5 THEN 'paediatrics' WHEN 6 THEN 'general-medicine' WHEN 7 THEN 'general-surgery' WHEN 8 THEN 'ent' WHEN 9 THEN 'ophthalmology' WHEN 10 THEN 'dermatology' WHEN 11 THEN 'pulmonology' WHEN 12 THEN 'gastroenterology' WHEN 13 THEN 'nephrology' WHEN 14 THEN 'urology' WHEN 15 THEN 'oncology' WHEN 16 THEN 'endocrinology' WHEN 17 THEN 'psychiatry' WHEN 18 THEN 'dental' WHEN 19 THEN 'plastic-surgery' WHEN 20 THEN 'anaesthesiology' WHEN 21 THEN 'radiology' WHEN 22 THEN 'emergency-medicine' WHEN 23 THEN 'physiotherapy' WHEN 24 THEN 'blood-bank' ELSE 'palliative-care' END slug,
    CASE g WHEN 1 THEN 'కార్డియాలజీ' WHEN 2 THEN 'న్యూరాలజీ' WHEN 3 THEN 'ఆర్థోపెడిక్స్' WHEN 4 THEN 'ప్రసూతి మరియు స్త్రీరోగాలు' WHEN 5 THEN 'పీడియాట్రిక్స్' WHEN 6 THEN 'జనరల్ మెడిసిన్' WHEN 7 THEN 'జనరల్ సర్జరీ' WHEN 8 THEN 'ఇఎన్టీ' WHEN 9 THEN 'నేత్ర విభాగం' WHEN 10 THEN 'చర్మ విభాగం' WHEN 11 THEN 'ఊపిరితిత్తుల విభాగం' WHEN 12 THEN 'గ్యాస్ట్రోఎంటరాలజీ' WHEN 13 THEN 'నెఫ్రాలజీ' WHEN 14 THEN 'యూరాలజీ' WHEN 15 THEN 'ఆంకాలజీ' WHEN 16 THEN 'ఎండోక్రినాలజీ' WHEN 17 THEN 'మానసిక ఆరోగ్యం' WHEN 18 THEN 'దంత వైద్యం' WHEN 19 THEN 'ప్లాస్టిక్ సర్జరీ' WHEN 20 THEN 'అనస్తీషియాలజీ' WHEN 21 THEN 'రేడియాలజీ' WHEN 22 THEN 'అత్యవసర వైద్యం' WHEN 23 THEN 'ఫిజియోథెరపీ' WHEN 24 THEN 'బ్లడ్ బ్యాంక్' ELSE 'పాలియేటివ్ కేర్' END te,
    CASE g WHEN 1 THEN 'Cardiology' WHEN 2 THEN 'Neurology' WHEN 3 THEN 'Orthopaedics' WHEN 4 THEN 'Obstetrics and Gynaecology' WHEN 5 THEN 'Paediatrics' WHEN 6 THEN 'General Medicine' WHEN 7 THEN 'General Surgery' WHEN 8 THEN 'ENT' WHEN 9 THEN 'Ophthalmology' WHEN 10 THEN 'Dermatology' WHEN 11 THEN 'Pulmonology' WHEN 12 THEN 'Gastroenterology' WHEN 13 THEN 'Nephrology' WHEN 14 THEN 'Urology' WHEN 15 THEN 'Oncology' WHEN 16 THEN 'Endocrinology' WHEN 17 THEN 'Psychiatry' WHEN 18 THEN 'Dental' WHEN 19 THEN 'Plastic Surgery' WHEN 20 THEN 'Anaesthesiology' WHEN 21 THEN 'Radiology' WHEN 22 THEN 'Emergency Medicine' WHEN 23 THEN 'Physiotherapy' WHEN 24 THEN 'Blood Bank' ELSE 'Palliative Care' END en
  ) names
) s
ON CONFLICT ("slug") DO UPDATE SET "nameTe"=EXCLUDED."nameTe","nameEn"=EXCLUDED."nameEn","summaryTe"=EXCLUDED."summaryTe","summaryEn"=EXCLUDED."summaryEn","status"='published',"publishedAt"=CURRENT_TIMESTAMP,"updatedAt"=CURRENT_TIMESTAMP
WHERE "Department"."mock" IS TRUE;

INSERT INTO "Doctor" ("id","slug","nameTe","nameEn","designationTe","designationEn","gender","qualificationsTe","qualificationsEn","experienceYears","languages","aboutTe","aboutEn","expertise","procedures","education","consultationFeePaise","featured","sortOrder","status","publishedAt","mock","updatedAt")
SELECT 'seed_doctor_'||lpad(g::text,3,'0'),
       'nmh-demo-'||lower(n.firstEn)||'-'||lower(n.lastEn),
       'డా. '||n.firstTe||' '||n.lastTe,'Dr. '||n.firstEn||' '||n.lastEn,
       CASE g%3 WHEN 0 THEN 'సీనియర్ కన్సల్టెంట్' WHEN 1 THEN 'కన్సల్టెంట్' ELSE 'అసోసియేట్ కన్సల్టెంట్' END,
       CASE g%3 WHEN 0 THEN 'Senior Consultant' WHEN 1 THEN 'Consultant' ELSE 'Associate Consultant' END,
       (CASE WHEN n.firstEn IN ('Lakshmi','Padmavathi','Sujatha','Anitha','Madhavi','Kalyani','Swathi','Bhavani','Sravani','Divya','Haritha','Revathi','Usha','Deepika','Keerthi') THEN 'female' ELSE 'male' END)::"Gender",
       q.qualificationsTe,q.qualificationsEn,
       3+(g%24),
       CASE WHEN g%4=0 THEN ARRAY['te','en','hi'] ELSE ARRAY['te','en'] END,
       'డెమో కోసం కల్పిత వైద్య ప్రొఫైల్: '||dept."nameTe"||' విభాగం. అనుభవం, సమయాలు మరియు ఫీజులు నమూనా మాత్రమే.',
       'Fictional demo profile for the '||dept."nameEn"||' department. Experience, schedules and fees are illustrative only.',
       jsonb_build_array(jsonb_build_object('te',dept."nameTe",'en',dept."nameEn")),
       '[]'::jsonb,
       jsonb_build_array(jsonb_build_object('te',q.qualificationsTe,'en',q.qualificationsEn)),
       30000+(g%6)*10000,g<=12,g-1,'published',CURRENT_TIMESTAMP,true,CURRENT_TIMESTAMP
FROM generate_series(1,60) g
CROSS JOIN LATERAL (
  SELECT
    (ARRAY['Venkata','Lakshmi','Srinivas','Padmavathi','Ramesh','Sujatha','Krishna','Anitha','Ravi','Madhavi','Suresh','Kalyani','Naresh','Swathi','Prasad','Bhavani','Mahesh','Sravani','Kiran','Divya','Rajesh','Haritha','Anil','Revathi','Gopal','Usha','Satish','Deepika','Vamsi','Keerthi'])[((g-1)%30)+1] firstEn,
    (ARRAY['వెంకట','లక్ష్మి','శ్రీనివాస్','పద్మావతి','రమేష్','సుజాత','కృష్ణ','అనిత','రవి','మాధవి','సురేష్','కళ్యాణి','నరేష్','స్వాతి','ప్రసాద్','భవాని','మహేష్','శ్రావణి','కిరణ్','దివ్య','రాజేష్','హరిత','అనిల్','రేవతి','గోపాల్','ఉష','సతీష్','దీపిక','వంశీ','కీర్తి'])[((g-1)%30)+1] firstTe,
    (ARRAY['Reddy','Rao','Naidu','Chowdary','Sharma','Varma','Prasad','Kumar','Devi','Murthy','Sastry','Babu'])[(floor((g-1)/5)::int)+1] lastEn,
    (ARRAY['రెడ్డి','రావు','నాయుడు','చౌదరి','శర్మ','వర్మ','ప్రసాద్','కుమార్','దేవి','మూర్తి','శాస్త్రి','బాబు'])[(floor((g-1)/5)::int)+1] lastTe
) n
JOIN "Department" dept ON dept.slug=CASE (g%25)
  WHEN 0 THEN 'cardiology' WHEN 1 THEN 'neurology' WHEN 2 THEN 'orthopaedics'
  WHEN 3 THEN 'obstetrics-gynaecology' WHEN 4 THEN 'paediatrics' WHEN 5 THEN 'general-medicine'
  WHEN 6 THEN 'general-surgery' WHEN 7 THEN 'ent' WHEN 8 THEN 'ophthalmology'
  WHEN 9 THEN 'dermatology' WHEN 10 THEN 'pulmonology' WHEN 11 THEN 'gastroenterology'
  WHEN 12 THEN 'nephrology' WHEN 13 THEN 'urology' WHEN 14 THEN 'oncology'
  WHEN 15 THEN 'endocrinology' WHEN 16 THEN 'psychiatry' WHEN 17 THEN 'dental'
  WHEN 18 THEN 'plastic-surgery' WHEN 19 THEN 'anaesthesiology' WHEN 20 THEN 'radiology'
  WHEN 21 THEN 'emergency-medicine' WHEN 22 THEN 'physiotherapy' WHEN 23 THEN 'blood-bank'
  ELSE 'palliative-care' END
CROSS JOIN LATERAL (
  SELECT
    CASE dept.slug
      WHEN 'cardiology' THEN 'MBBS, MD (General Medicine), DM (Cardiology)'
      WHEN 'neurology' THEN 'MBBS, MD (General Medicine), DM (Neurology)'
      WHEN 'orthopaedics' THEN 'MBBS, MS (Orthopaedics)'
      WHEN 'obstetrics-gynaecology' THEN 'MBBS, MS (Obstetrics and Gynaecology)'
      WHEN 'paediatrics' THEN 'MBBS, MD (Paediatrics)'
      WHEN 'general-medicine' THEN 'MBBS, MD (General Medicine)'
      WHEN 'general-surgery' THEN 'MBBS, MS (General Surgery)'
      WHEN 'ent' THEN 'MBBS, MS (Otorhinolaryngology)'
      WHEN 'ophthalmology' THEN 'MBBS, MS (Ophthalmology)'
      WHEN 'dermatology' THEN 'MBBS, MD (Dermatology)'
      WHEN 'pulmonology' THEN 'MBBS, MD (Respiratory Medicine)'
      WHEN 'gastroenterology' THEN 'MBBS, MD (General Medicine), DM (Gastroenterology)'
      WHEN 'nephrology' THEN 'MBBS, MD (General Medicine), DM (Nephrology)'
      WHEN 'urology' THEN 'MBBS, MS (General Surgery), MCh (Urology)'
      WHEN 'oncology' THEN 'MBBS, MD (Radiation Oncology)'
      WHEN 'endocrinology' THEN 'MBBS, MD (General Medicine), DM (Endocrinology)'
      WHEN 'psychiatry' THEN 'MBBS, MD (Psychiatry)'
      WHEN 'dental' THEN 'BDS, MDS'
      WHEN 'plastic-surgery' THEN 'MBBS, MS (General Surgery), MCh (Plastic Surgery)'
      WHEN 'anaesthesiology' THEN 'MBBS, MD (Anaesthesiology)'
      WHEN 'radiology' THEN 'MBBS, MD (Radiodiagnosis)'
      WHEN 'emergency-medicine' THEN 'MBBS, MD (Emergency Medicine)'
      WHEN 'physiotherapy' THEN 'BPT, MPT'
      WHEN 'blood-bank' THEN 'MBBS, MD (Pathology)'
      ELSE 'MBBS, MD (Palliative Medicine)'
    END qualificationsEn,
    CASE dept.slug
      WHEN 'cardiology' THEN 'MBBS, MD (జనరల్ మెడిసిన్), DM (కార్డియాలజీ)'
      WHEN 'neurology' THEN 'MBBS, MD (జనరల్ మెడిసిన్), DM (న్యూరాలజీ)'
      WHEN 'orthopaedics' THEN 'MBBS, MS (ఆర్థోపెడిక్స్)'
      WHEN 'obstetrics-gynaecology' THEN 'MBBS, MS (ప్రసూతి మరియు స్త్రీరోగాలు)'
      WHEN 'paediatrics' THEN 'MBBS, MD (పీడియాట్రిక్స్)'
      WHEN 'general-medicine' THEN 'MBBS, MD (జనరల్ మెడిసిన్)'
      WHEN 'general-surgery' THEN 'MBBS, MS (జనరల్ సర్జరీ)'
      WHEN 'ent' THEN 'MBBS, MS (చెవి, ముక్కు, గొంతు)'
      WHEN 'ophthalmology' THEN 'MBBS, MS (నేత్ర వైద్యం)'
      WHEN 'dermatology' THEN 'MBBS, MD (చర్మ వైద్యం)'
      WHEN 'pulmonology' THEN 'MBBS, MD (శ్వాసకోశ వైద్యం)'
      WHEN 'gastroenterology' THEN 'MBBS, MD (జనరల్ మెడిసిన్), DM (గ్యాస్ట్రోఎంటరాలజీ)'
      WHEN 'nephrology' THEN 'MBBS, MD (జనరల్ మెడిసిన్), DM (నెఫ్రాలజీ)'
      WHEN 'urology' THEN 'MBBS, MS (జనరల్ సర్జరీ), MCh (యూరాలజీ)'
      WHEN 'oncology' THEN 'MBBS, MD (రేడియేషన్ ఆంకాలజీ)'
      WHEN 'endocrinology' THEN 'MBBS, MD (జనరల్ మెడిసిన్), DM (ఎండోక్రినాలజీ)'
      WHEN 'psychiatry' THEN 'MBBS, MD (సైకియాట్రీ)'
      WHEN 'dental' THEN 'BDS, MDS'
      WHEN 'plastic-surgery' THEN 'MBBS, MS (జనరల్ సర్జరీ), MCh (ప్లాస్టిక్ సర్జరీ)'
      WHEN 'anaesthesiology' THEN 'MBBS, MD (అనస్తీషియాలజీ)'
      WHEN 'radiology' THEN 'MBBS, MD (రేడియో డయాగ్నోసిస్)'
      WHEN 'emergency-medicine' THEN 'MBBS, MD (ఎమర్జెన్సీ మెడిసిన్)'
      WHEN 'physiotherapy' THEN 'BPT, MPT'
      WHEN 'blood-bank' THEN 'MBBS, MD (పాథాలజీ)'
      ELSE 'MBBS, MD (పాలియేటివ్ మెడిసిన్)'
    END qualificationsTe
) q
ON CONFLICT ("id") DO UPDATE SET
  "slug"=EXCLUDED."slug",
  "nameTe"=EXCLUDED."nameTe","nameEn"=EXCLUDED."nameEn",
  "designationTe"=EXCLUDED."designationTe","designationEn"=EXCLUDED."designationEn",
  "qualificationsTe"=EXCLUDED."qualificationsTe","qualificationsEn"=EXCLUDED."qualificationsEn",
  "experienceYears"=EXCLUDED."experienceYears","languages"=EXCLUDED."languages",
  "aboutTe"=EXCLUDED."aboutTe","aboutEn"=EXCLUDED."aboutEn",
  "expertise"=EXCLUDED."expertise","procedures"=EXCLUDED."procedures","education"=EXCLUDED."education",
  "consultationFeePaise"=EXCLUDED."consultationFeePaise","status"='published',
  "publishedAt"=CURRENT_TIMESTAMP,"updatedAt"=CURRENT_TIMESTAMP
WHERE "Doctor"."mock" IS TRUE;

INSERT INTO "DoctorDepartment" ("doctorId","departmentId","isPrimary")
SELECT d.id,dept.id,true
FROM "Doctor" d
JOIN LATERAL (
  SELECT id FROM "Department"
  WHERE slug=CASE ((substring(d.id from '[0-9]+$'))::int%25)
    WHEN 0 THEN 'cardiology' WHEN 1 THEN 'neurology' WHEN 2 THEN 'orthopaedics'
    WHEN 3 THEN 'obstetrics-gynaecology' WHEN 4 THEN 'paediatrics' WHEN 5 THEN 'general-medicine'
    WHEN 6 THEN 'general-surgery' WHEN 7 THEN 'ent' WHEN 8 THEN 'ophthalmology'
    WHEN 9 THEN 'dermatology' WHEN 10 THEN 'pulmonology' WHEN 11 THEN 'gastroenterology'
    WHEN 12 THEN 'nephrology' WHEN 13 THEN 'urology' WHEN 14 THEN 'oncology'
    WHEN 15 THEN 'endocrinology' WHEN 16 THEN 'psychiatry' WHEN 17 THEN 'dental'
    WHEN 18 THEN 'plastic-surgery' WHEN 19 THEN 'anaesthesiology' WHEN 20 THEN 'radiology'
    WHEN 21 THEN 'emergency-medicine' WHEN 22 THEN 'physiotherapy' WHEN 23 THEN 'blood-bank'
    ELSE 'palliative-care' END
  LIMIT 1
) dept ON true
WHERE d.mock
ON CONFLICT ("doctorId","departmentId") DO UPDATE SET "isPrimary"=true;

INSERT INTO "DoctorSchedule" ("id","doctorId","departmentId","weekday","startMinute","endMinute","room","floorTe","floorEn","slotMinutes","maxTokens","mock","updatedAt")
SELECT 'seed_schedule_'||lpad(g::text,3,'0')||'_'||w.weekday,d.id,dd."departmentId",w.weekday,540,1020,'OPD-'||(100+(g%20)),'మొదటి అంతస్తు','First floor',15,32,true,CURRENT_TIMESTAMP
FROM generate_series(1,60) g
JOIN "Doctor" d ON d.id='seed_doctor_'||lpad(g::text,3,'0')
JOIN "DoctorDepartment" dd ON dd."doctorId"=d.id AND dd."isPrimary" IS TRUE
CROSS JOIN (VALUES (1),(2),(3),(4),(5),(6)) w(weekday)
ON CONFLICT ("id") DO UPDATE SET "startMinute"=EXCLUDED."startMinute","endMinute"=EXCLUDED."endMinute","updatedAt"=CURRENT_TIMESTAMP
WHERE "DoctorSchedule"."mock" IS TRUE;

INSERT INTO nmh_seed_summary(category, inserted, updated, skipped)
SELECT 'Departments and Doctors',
       (SELECT count(*) FROM "Department" WHERE mock)+(SELECT count(*) FROM "Doctor" WHERE mock),
       0,0;
COMMIT;
\echo '  Status: SUCCESS'
