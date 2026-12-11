\set ON_ERROR_STOP on
\pset pager off
\encoding UTF8
\echo '================================================='
\echo 'NARAYANA HOSPITAL & MEDICAL COLLEGE'
\echo 'MOCK DATA CLEANUP'
\echo '================================================='
\echo 'Database:' :DBNAME
\echo 'Only records explicitly marked mock=true (and dependent link rows) are targeted.'

CREATE TEMP TABLE purge_delete_counts (
  category text NOT NULL,
  table_name text NOT NULL,
  deleted bigint NOT NULL
) ON COMMIT PRESERVE ROWS;
GRANT INSERT, SELECT ON purge_delete_counts TO nmh_maintenance;

BEGIN;
SET LOCAL ROLE nmh_maintenance;

\echo ''
\echo '[1] Checking mock data records'
SELECT current_database() AS database_name,
  (SELECT count(*) FROM "Appointment" WHERE mock) +
  (SELECT count(*) FROM "Patient" WHERE mock) +
  (SELECT count(*) FROM "Doctor" WHERE mock) +
  (SELECT count(*) FROM "Department" WHERE mock) +
  (SELECT count(*) FROM "Service" WHERE mock) +
  (SELECT count(*) FROM "ServiceCategory" WHERE mock) +
  (SELECT count(*) FROM "LabTest" WHERE mock) +
  (SELECT count(*) FROM "LabCategory" WHERE mock) +
  (SELECT count(*) FROM "Package" WHERE mock) +
  (SELECT count(*) FROM "Scheme" WHERE mock) +
  (SELECT count(*) FROM "Insurer" WHERE mock) +
  (SELECT count(*) FROM "Medicine" WHERE mock) +
  (SELECT count(*) FROM "StockBatch" WHERE mock) +
  (SELECT count(*) FROM "CollegeDepartment" WHERE mock) +
  (SELECT count(*) FROM "Faculty" WHERE mock) +
  (SELECT count(*) FROM "Course" WHERE mock) +
  (SELECT count(*) FROM "User" WHERE mock) +
  (SELECT count(*) FROM "Page" WHERE mock) +
  (SELECT count(*) FROM "ContentBlock" WHERE mock) +
  (SELECT count(*) FROM "Setting" WHERE mock) AS mock_records_found;
\echo 'Status: SUCCESS'

\echo ''
\echo '[2] Pre-cleanup summary'
SELECT 'Appointments' AS category, count(*) AS mock_records FROM "Appointment" WHERE mock
UNION ALL SELECT 'Patients', count(*) FROM "Patient" WHERE mock
UNION ALL SELECT 'Doctors', count(*) FROM "Doctor" WHERE mock
UNION ALL SELECT 'Departments', count(*) FROM "Department" WHERE mock
UNION ALL SELECT 'Services', count(*) FROM "Service" WHERE mock
UNION ALL SELECT 'Lab Tests', count(*) FROM "LabTest" WHERE mock
UNION ALL SELECT 'Packages', count(*) FROM "Package" WHERE mock
UNION ALL SELECT 'Medicines', count(*) FROM "Medicine" WHERE mock
UNION ALL SELECT 'College Departments', count(*) FROM "CollegeDepartment" WHERE mock
UNION ALL SELECT 'Faculty', count(*) FROM "Faculty" WHERE mock
UNION ALL SELECT 'Courses', count(*) FROM "Course" WHERE mock
UNION ALL SELECT 'Staff and Demo Users', count(*) FROM "User" WHERE mock
UNION ALL SELECT 'Public Pages', count(*) FROM "Page" WHERE mock
UNION ALL SELECT 'Settings', count(*) FROM "Setting" WHERE mock;

\echo ''
\echo '[3] Starting cleanup'

\echo ''
\echo '[4] Deleting mock appointments'
DO $purge$
DECLARE n bigint;
BEGIN
  DELETE FROM "Appointment" WHERE mock;
  GET DIAGNOSTICS n = ROW_COUNT;
  INSERT INTO pg_temp.purge_delete_counts VALUES ('Appointments', 'Appointment', n);
  RAISE NOTICE 'Appointments deleted: %', n;
END
$purge$;

\echo ''
\echo '[5] Deleting mock patients'
DO $purge$
DECLARE n bigint;
BEGIN
  DELETE FROM "Patient" WHERE mock;
  GET DIAGNOSTICS n = ROW_COUNT;
  INSERT INTO pg_temp.purge_delete_counts VALUES ('Patients', 'Patient', n);
  RAISE NOTICE 'Patients deleted: %', n;
END
$purge$;

\echo ''
\echo '[6] Deleting mock doctors'
DO $purge$
DECLARE n bigint;
BEGIN
  DELETE FROM "DoctorSchedule" WHERE mock;
  GET DIAGNOSTICS n = ROW_COUNT;
  INSERT INTO pg_temp.purge_delete_counts VALUES ('Doctors', 'DoctorSchedule', n);
  RAISE NOTICE 'Doctor schedules deleted: %', n;

  DELETE FROM "DoctorDepartment" dd
  USING "Doctor" d
  WHERE dd."doctorId" = d.id AND d.mock;
  GET DIAGNOSTICS n = ROW_COUNT;
  INSERT INTO pg_temp.purge_delete_counts VALUES ('Doctors', 'DoctorDepartment', n);
  RAISE NOTICE 'Doctor-department links deleted: %', n;

  DELETE FROM "Doctor" WHERE mock;
  GET DIAGNOSTICS n = ROW_COUNT;
  INSERT INTO pg_temp.purge_delete_counts VALUES ('Doctors', 'Doctor', n);
  RAISE NOTICE 'Doctors deleted: %', n;
END
$purge$;

\echo ''
\echo '[7] Deleting other identified mock records'
DO $purge$
DECLARE n bigint;
BEGIN
  DELETE FROM "UserRole" ur USING "User" u WHERE ur."userId" = u.id AND u.mock;
  GET DIAGNOSTICS n = ROW_COUNT;
  INSERT INTO pg_temp.purge_delete_counts VALUES ('Staff and Demo Users', 'UserRole', n);
  RAISE NOTICE 'Mock user-role links deleted: %', n;
  DELETE FROM "User" WHERE mock;
  GET DIAGNOSTICS n = ROW_COUNT;
  INSERT INTO pg_temp.purge_delete_counts VALUES ('Staff and Demo Users', 'User', n);
  RAISE NOTICE 'Mock users deleted: %', n;

  DELETE FROM "Faculty" WHERE mock;
  GET DIAGNOSTICS n = ROW_COUNT;
  INSERT INTO pg_temp.purge_delete_counts VALUES ('College Data', 'Faculty', n);
  RAISE NOTICE 'Mock faculty deleted: %', n;
  DELETE FROM "CollegeDepartment" WHERE mock;
  GET DIAGNOSTICS n = ROW_COUNT;
  INSERT INTO pg_temp.purge_delete_counts VALUES ('College Data', 'CollegeDepartment', n);
  RAISE NOTICE 'Mock college departments deleted: %', n;
  DELETE FROM "Course" WHERE mock;
  GET DIAGNOSTICS n = ROW_COUNT;
  INSERT INTO pg_temp.purge_delete_counts VALUES ('College Data', 'Course', n);
  RAISE NOTICE 'Mock courses deleted: %', n;

  DELETE FROM "StockBatch" WHERE mock;
  GET DIAGNOSTICS n = ROW_COUNT;
  INSERT INTO pg_temp.purge_delete_counts VALUES ('Hospital Catalog', 'StockBatch', n);
  RAISE NOTICE 'Mock stock batches deleted: %', n;
  DELETE FROM "Medicine" WHERE mock;
  GET DIAGNOSTICS n = ROW_COUNT;
  INSERT INTO pg_temp.purge_delete_counts VALUES ('Hospital Catalog', 'Medicine', n);
  RAISE NOTICE 'Mock medicines deleted: %', n;

  DELETE FROM "PackageDepartment" pd USING "Package" p WHERE pd."packageId" = p.id AND p.mock;
  GET DIAGNOSTICS n = ROW_COUNT;
  INSERT INTO pg_temp.purge_delete_counts VALUES ('Hospital Catalog', 'PackageDepartment', n);
  DELETE FROM "PackageItem" pi USING "Package" p WHERE pi."packageId" = p.id AND p.mock;
  GET DIAGNOSTICS n = ROW_COUNT;
  INSERT INTO pg_temp.purge_delete_counts VALUES ('Hospital Catalog', 'PackageItem', n);
  DELETE FROM "Package" WHERE mock;
  GET DIAGNOSTICS n = ROW_COUNT;
  INSERT INTO pg_temp.purge_delete_counts VALUES ('Hospital Catalog', 'Package', n);
  RAISE NOTICE 'Mock packages and their links deleted.';

  DELETE FROM "LabTest" WHERE mock;
  GET DIAGNOSTICS n = ROW_COUNT;
  INSERT INTO pg_temp.purge_delete_counts VALUES ('Hospital Catalog', 'LabTest', n);
  DELETE FROM "LabCategory" WHERE mock;
  GET DIAGNOSTICS n = ROW_COUNT;
  INSERT INTO pg_temp.purge_delete_counts VALUES ('Hospital Catalog', 'LabCategory', n);
  DELETE FROM "ServiceDoctor" sd USING "Service" s WHERE sd."serviceId" = s.id AND s.mock;
  GET DIAGNOSTICS n = ROW_COUNT;
  INSERT INTO pg_temp.purge_delete_counts VALUES ('Hospital Catalog', 'ServiceDoctor', n);
  DELETE FROM "ServiceLabTest" sl USING "Service" s WHERE sl."serviceId" = s.id AND s.mock;
  GET DIAGNOSTICS n = ROW_COUNT;
  INSERT INTO pg_temp.purge_delete_counts VALUES ('Hospital Catalog', 'ServiceLabTest', n);
  DELETE FROM "Service" WHERE mock;
  GET DIAGNOSTICS n = ROW_COUNT;
  INSERT INTO pg_temp.purge_delete_counts VALUES ('Hospital Catalog', 'Service', n);
  DELETE FROM "ServiceCategory" WHERE mock;
  GET DIAGNOSTICS n = ROW_COUNT;
  INSERT INTO pg_temp.purge_delete_counts VALUES ('Hospital Catalog', 'ServiceCategory', n);

  DELETE FROM "Scheme" WHERE mock;
  GET DIAGNOSTICS n = ROW_COUNT;
  INSERT INTO pg_temp.purge_delete_counts VALUES ('Hospital Catalog', 'Scheme', n);
  DELETE FROM "Insurer" WHERE mock;
  GET DIAGNOSTICS n = ROW_COUNT;
  INSERT INTO pg_temp.purge_delete_counts VALUES ('Hospital Catalog', 'Insurer', n);
  DELETE FROM "Department" WHERE mock;
  GET DIAGNOSTICS n = ROW_COUNT;
  INSERT INTO pg_temp.purge_delete_counts VALUES ('Departments', 'Department', n);

  DELETE FROM "ContentBlock" WHERE mock;
  GET DIAGNOSTICS n = ROW_COUNT;
  INSERT INTO pg_temp.purge_delete_counts VALUES ('Public Content', 'ContentBlock', n);
  DELETE FROM "Page" WHERE mock;
  GET DIAGNOSTICS n = ROW_COUNT;
  INSERT INTO pg_temp.purge_delete_counts VALUES ('Public Content', 'Page', n);
  DELETE FROM "Setting" WHERE mock;
  GET DIAGNOSTICS n = ROW_COUNT;
  INSERT INTO pg_temp.purge_delete_counts VALUES ('Public Content', 'Setting', n);
END
$purge$;

\echo ''
\echo 'Actual deletion counts'
SELECT category, table_name, deleted
FROM pg_temp.purge_delete_counts
ORDER BY category, table_name;

\echo ''
\echo '[8] Committing transaction'
COMMIT;
\echo 'Status: SUCCESS'

\echo ''
\echo '[9] Post-cleanup verification'
SELECT
  (SELECT count(*) FROM "Appointment" WHERE mock) +
  (SELECT count(*) FROM "Patient" WHERE mock) +
  (SELECT count(*) FROM "Doctor" WHERE mock) +
  (SELECT count(*) FROM "Department" WHERE mock) +
  (SELECT count(*) FROM "Service" WHERE mock) +
  (SELECT count(*) FROM "ServiceCategory" WHERE mock) +
  (SELECT count(*) FROM "LabTest" WHERE mock) +
  (SELECT count(*) FROM "LabCategory" WHERE mock) +
  (SELECT count(*) FROM "Package" WHERE mock) +
  (SELECT count(*) FROM "Scheme" WHERE mock) +
  (SELECT count(*) FROM "Insurer" WHERE mock) +
  (SELECT count(*) FROM "Medicine" WHERE mock) +
  (SELECT count(*) FROM "StockBatch" WHERE mock) +
  (SELECT count(*) FROM "CollegeDepartment" WHERE mock) +
  (SELECT count(*) FROM "Faculty" WHERE mock) +
  (SELECT count(*) FROM "Course" WHERE mock) +
  (SELECT count(*) FROM "User" WHERE mock) +
  (SELECT count(*) FROM "Page" WHERE mock) +
  (SELECT count(*) FROM "ContentBlock" WHERE mock) +
  (SELECT count(*) FROM "Setting" WHERE mock) AS remaining_mock_records;

\echo ''
\echo '================================================='
\echo 'MOCK DATA CLEANUP COMPLETED'
\echo 'Status: SUCCESS'
\echo '================================================='
