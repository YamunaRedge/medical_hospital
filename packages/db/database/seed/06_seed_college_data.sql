\set ON_ERROR_STOP on
\encoding UTF8
\echo '  [SQL] College departments, faculty and courses'
BEGIN;
INSERT INTO "CollegeDepartment" ("id","slug","nameTe","nameEn","overviewTe","overviewEn","sortOrder","status","publishedAt","mock","updatedAt")
SELECT 'seed_college_dept_'||g,
       'college-department-'||g,'కాలేజీ విభాగం '||g,'College Department '||g,
       'నమూనా అకడమిక్ విభాగం','Sample academic department',g-1,'published',CURRENT_TIMESTAMP,true,CURRENT_TIMESTAMP
FROM generate_series(1,12) g
ON CONFLICT ("slug") DO UPDATE SET "nameTe"=EXCLUDED."nameTe","nameEn"=EXCLUDED."nameEn","status"='published',"publishedAt"=CURRENT_TIMESTAMP,"updatedAt"=CURRENT_TIMESTAMP
WHERE "CollegeDepartment"."mock" IS TRUE;

INSERT INTO "Faculty" ("id","slug","departmentId","nameTe","nameEn","designationTe","designationEn","qualificationsTe","qualificationsEn","sortOrder","status","publishedAt","mock","updatedAt")
SELECT 'seed_faculty_'||lpad(g::text,3,'0'),'faculty-sample-'||lpad(g::text,3,'0'),
       cd.id,'ప్రొఫెసర్ నమూనా '||g,'Professor Sample '||g,'ప్రొఫెసర్','Professor','MBBS, MD (నమూనా)','MBBS, MD (sample)',g-1,'published',CURRENT_TIMESTAMP,true,CURRENT_TIMESTAMP
FROM generate_series(1,60) g
JOIN "CollegeDepartment" cd ON cd.id='seed_college_dept_'||((g-1)%12+1)
ON CONFLICT ("slug") DO UPDATE SET "nameTe"=EXCLUDED."nameTe","nameEn"=EXCLUDED."nameEn","status"='published',"publishedAt"=CURRENT_TIMESTAMP,"updatedAt"=CURRENT_TIMESTAMP
WHERE "Faculty"."mock" IS TRUE;

INSERT INTO "Course" ("id","slug","level","nameTe","nameEn","durationTe","durationEn","eligibilityTe","eligibilityEn","sortOrder","status","publishedAt","mock","updatedAt")
SELECT 'seed_course_'||lpad(g::text,2,'0'),'mock-course-'||lpad(g::text,2,'0'),
       (CASE g%6 WHEN 0 THEN 'nursing' WHEN 1 THEN 'paramedical' WHEN 2 THEN 'pharmacy' WHEN 3 THEN 'pg' WHEN 4 THEN 'superspeciality' ELSE 'ug' END)::"CourseLevel",
       'నమూనా కోర్సు '||g,'Sample Course '||g,'నమూనా వ్యవధి','Sample duration','నమూనా అర్హత','Sample eligibility',g-1,'published',CURRENT_TIMESTAMP,true,CURRENT_TIMESTAMP
FROM generate_series(1,12) g
ON CONFLICT ("slug") DO UPDATE SET "nameTe"=EXCLUDED."nameTe","nameEn"=EXCLUDED."nameEn","status"='published',"publishedAt"=CURRENT_TIMESTAMP,"updatedAt"=CURRENT_TIMESTAMP
WHERE "Course"."mock" IS TRUE;

INSERT INTO nmh_seed_summary(category, inserted, updated, skipped)
SELECT 'College Data',
 (SELECT count(*) FROM "CollegeDepartment" WHERE mock)+(SELECT count(*) FROM "Faculty" WHERE mock)+(SELECT count(*) FROM "Course" WHERE mock),0,0;
COMMIT;
\echo '  Status: SUCCESS'
