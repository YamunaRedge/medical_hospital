\set ON_ERROR_STOP on
\pset pager off
\encoding UTF8
\echo '================================================='
\echo 'NARAYANA HOSPITAL & MEDICAL COLLEGE'
\echo 'POSTGRESQL MOCK DATA SEED EXECUTION'
\echo '================================================='
\echo 'Database:' :DBNAME
SELECT 'PostgreSQL: ' || version();
\echo 'Execution Mode: LOCAL DEVELOPMENT'
\echo ''

DROP TABLE IF EXISTS pg_temp.nmh_seed_summary;
CREATE TEMP TABLE nmh_seed_summary (
  category text PRIMARY KEY,
  inserted bigint NOT NULL DEFAULT 0,
  updated bigint NOT NULL DEFAULT 0,
  skipped bigint NOT NULL DEFAULT 0
);

\echo '[1/8] Reference Data'
\ir seed/00_seed_reference_data.sql
SELECT '  Inserted: '||inserted||'  Updated: '||updated||'  Skipped: '||skipped FROM nmh_seed_summary WHERE category='Reference Data';
\echo '[2/8] Public Settings'
\ir seed/01_seed_public_settings.sql
SELECT '  Inserted: '||inserted||'  Updated: '||updated||'  Skipped: '||skipped FROM nmh_seed_summary WHERE category='Public Settings';
\echo '[3/8] Website Pages'
\ir seed/02_seed_pages.sql
SELECT '  Inserted: '||inserted||'  Updated: '||updated||'  Skipped: '||skipped FROM nmh_seed_summary WHERE category='Website Pages';
\echo '[4/8] Departments and Doctors'
\ir seed/03_seed_departments.sql
SELECT '  Inserted: '||inserted||'  Updated: '||updated||'  Skipped: '||skipped FROM nmh_seed_summary WHERE category='Departments and Doctors';
\echo '[5/8] Staff and Demo Users'
\ir seed/05_seed_demo_users.sql
SELECT '  Inserted: '||inserted||'  Updated: '||updated||'  Skipped: '||skipped FROM nmh_seed_summary WHERE category='Staff and Demo Users';
\echo '[6/8] Hospital Data'
\ir seed/04_seed_hospital_data.sql
SELECT '  Inserted: '||inserted||'  Updated: '||updated||'  Skipped: '||skipped FROM nmh_seed_summary WHERE category='Hospital Data';
\echo '[7/8] College Data'
\ir seed/06_seed_college_data.sql
SELECT '  Inserted: '||inserted||'  Updated: '||updated||'  Skipped: '||skipped FROM nmh_seed_summary WHERE category='College Data';
\echo '[8/8] Patients and Appointments'
\ir seed/07_seed_mock_dataset.sql
SELECT '  Inserted: '||inserted||'  Updated: '||updated||'  Skipped: '||skipped FROM nmh_seed_summary WHERE category='Patients and Appointments';

\echo ''
\echo '================================================='
\echo 'FINAL SEED EXECUTION SUMMARY'
\echo '================================================='
SELECT 'Reference Data' AS category, count(*) AS mock_role_records FROM "Role" WHERE id LIKE 'seed_role_%'
UNION ALL
SELECT 'Public Settings', count(*) FROM "Setting" WHERE mock
UNION ALL
SELECT 'Website Pages', count(*) FROM "Page" WHERE mock
UNION ALL
SELECT 'Departments', count(*) FROM "Department" WHERE mock
UNION ALL
SELECT 'Doctors', count(*) FROM "Doctor" WHERE mock
UNION ALL
SELECT 'Staff and Demo Users', count(*) FROM "User" WHERE mock
UNION ALL
SELECT 'Hospital Catalog', (SELECT count(*) FROM "Service" WHERE mock)+(SELECT count(*) FROM "LabTest" WHERE mock)+(SELECT count(*) FROM "Package" WHERE mock)+(SELECT count(*) FROM "Medicine" WHERE mock)+(SELECT count(*) FROM "Scheme" WHERE mock)+(SELECT count(*) FROM "Insurer" WHERE mock)
UNION ALL
SELECT 'College Data', (SELECT count(*) FROM "CollegeDepartment" WHERE mock)+(SELECT count(*) FROM "Faculty" WHERE mock)+(SELECT count(*) FROM "Course" WHERE mock)
UNION ALL
SELECT 'Patients', count(*) FROM "Patient" WHERE mock
UNION ALL
SELECT 'Appointments', count(*) FROM "Appointment" WHERE mock;

\echo ''
\echo 'Execution Status: SUCCESS'
\echo '================================================='
