\set ON_ERROR_STOP on
\pset pager off
\encoding UTF8
\echo 'Seed verification summary'

SELECT
  (SELECT count(*) FROM "Department") AS departments,
  (SELECT count(*) FROM "Doctor") AS doctors,
  (SELECT count(*) FROM "User") AS staff_users,
  (SELECT count(*) FROM "Patient") AS patients,
  (SELECT count(*) FROM "Appointment") AS appointments,
  (SELECT count(*) FROM "Page") AS public_pages,
  (SELECT count(*) FROM "ContentBlock") AS content_blocks,
  (SELECT count(*) FROM "Setting") AS public_settings,
  (SELECT count(*) FROM "ServiceCategory") AS service_categories,
  (SELECT count(*) FROM "Service") AS services,
  (SELECT count(*) FROM "LabCategory") AS lab_categories,
  (SELECT count(*) FROM "LabTest") AS lab_tests,
  (SELECT count(*) FROM "Package") AS packages,
  (SELECT count(*) FROM "Scheme") AS schemes,
  (SELECT count(*) FROM "Insurer") AS insurers,
  (SELECT count(*) FROM "Medicine") AS medicines,
  (SELECT count(*) FROM "StockBatch") AS medicine_batches,
  (SELECT count(*) FROM "DoctorDepartment") AS doctor_department_links,
  (SELECT count(*) FROM "DoctorSchedule") AS doctor_schedules,
  (SELECT count(*) FROM "PackageDepartment") AS package_department_links,
  (SELECT count(*) FROM "PackageItem") AS package_items,
  (SELECT count(*) FROM "ServiceDoctor") AS service_doctor_links,
  (SELECT count(*) FROM "Order") AS orders,
  (SELECT count(*) FROM "Bill") AS bills,
  (SELECT count(*) FROM "Role") AS roles,
  (SELECT count(*) FROM "Permission") AS permissions,
  (SELECT count(*) FROM "RolePermission") AS role_permissions,
  (SELECT count(*) FROM "CollegeDepartment") AS college_departments,
  (SELECT count(*) FROM "Faculty") AS faculty,
  (SELECT count(*) FROM "Course") AS courses;

\echo 'Mock records remaining by category'
SELECT 'Appointments' AS category, count(*) AS mock_records FROM "Appointment" WHERE mock
UNION ALL SELECT 'Patients', count(*) FROM "Patient" WHERE mock
UNION ALL SELECT 'Doctors', count(*) FROM "Doctor" WHERE mock
UNION ALL SELECT 'Departments', count(*) FROM "Department" WHERE mock
UNION ALL SELECT 'Services', count(*) FROM "Service" WHERE mock
UNION ALL SELECT 'Service categories', count(*) FROM "ServiceCategory" WHERE mock
UNION ALL SELECT 'Lab tests', count(*) FROM "LabTest" WHERE mock
UNION ALL SELECT 'Lab categories', count(*) FROM "LabCategory" WHERE mock
UNION ALL SELECT 'Packages', count(*) FROM "Package" WHERE mock
UNION ALL SELECT 'Medicines', count(*) FROM "Medicine" WHERE mock
UNION ALL SELECT 'Stock batches', count(*) FROM "StockBatch" WHERE mock
UNION ALL SELECT 'Schemes', count(*) FROM "Scheme" WHERE mock
UNION ALL SELECT 'Insurers', count(*) FROM "Insurer" WHERE mock
UNION ALL SELECT 'College departments', count(*) FROM "CollegeDepartment" WHERE mock
UNION ALL SELECT 'Faculty', count(*) FROM "Faculty" WHERE mock
UNION ALL SELECT 'Courses', count(*) FROM "Course" WHERE mock
UNION ALL SELECT 'Staff and demo users', count(*) FROM "User" WHERE mock
UNION ALL SELECT 'Public pages', count(*) FROM "Page" WHERE mock
UNION ALL SELECT 'Settings', count(*) FROM "Setting" WHERE mock;

\echo 'Duplicate checks (expected: zero groups; values are not printed)'
SELECT 'department.slug' AS key_name,count(*) AS duplicate_groups
FROM (SELECT slug FROM "Department" GROUP BY slug HAVING count(*) > 1) q
UNION ALL SELECT 'doctor.slug',count(*) FROM (SELECT slug FROM "Doctor" GROUP BY slug HAVING count(*) > 1) q
UNION ALL SELECT 'service.slug',count(*) FROM (SELECT slug FROM "Service" GROUP BY slug HAVING count(*) > 1) q
UNION ALL SELECT 'package.slug',count(*) FROM (SELECT slug FROM "Package" GROUP BY slug HAVING count(*) > 1) q
UNION ALL SELECT 'lab_test.slug',count(*) FROM (SELECT slug FROM "LabTest" GROUP BY slug HAVING count(*) > 1) q
UNION ALL SELECT 'medicine.slug',count(*) FROM (SELECT slug FROM "Medicine" GROUP BY slug HAVING count(*) > 1) q
UNION ALL SELECT 'patient.uhid',count(*) FROM (SELECT "uhid" FROM "Patient" GROUP BY "uhid" HAVING count(*) > 1) q
UNION ALL SELECT 'appointment.referenceCode',count(*) FROM (SELECT "referenceCode" FROM "Appointment" GROUP BY "referenceCode" HAVING count(*) > 1) q
UNION ALL SELECT 'medicine.sku',count(*) FROM (SELECT "sku" FROM "Medicine" GROUP BY "sku" HAVING count(*) > 1) q
UNION ALL SELECT 'user.email',count(*) FROM (SELECT email FROM "User" WHERE email IS NOT NULL GROUP BY email HAVING count(*) > 1) q
UNION ALL SELECT 'user.username',count(*) FROM (SELECT username FROM "User" WHERE username IS NOT NULL GROUP BY username HAVING count(*) > 1) q;

\echo 'Orphan checks (expected: zero rows)'
SELECT 'appointment.patient' AS relation_name,count(*) AS orphan_rows
FROM "Appointment" a LEFT JOIN "Patient" p ON p.id=a."patientId" WHERE p.id IS NULL
UNION ALL SELECT 'appointment.department',count(*)
FROM "Appointment" a LEFT JOIN "Department" d ON d.id=a."departmentId" WHERE d.id IS NULL
UNION ALL SELECT 'appointment.doctor_nonnull',count(*)
FROM "Appointment" a LEFT JOIN "Doctor" d ON d.id=a."doctorId" WHERE a."doctorId" IS NOT NULL AND d.id IS NULL
UNION ALL SELECT 'doctor_department',count(*)
FROM "DoctorDepartment" x LEFT JOIN "Doctor" d ON d.id=x."doctorId" LEFT JOIN "Department" dep ON dep.id=x."departmentId"
WHERE d.id IS NULL OR dep.id IS NULL
UNION ALL SELECT 'doctor_schedule',count(*)
FROM "DoctorSchedule" x LEFT JOIN "Doctor" d ON d.id=x."doctorId" LEFT JOIN "Department" dep ON dep.id=x."departmentId"
WHERE d.id IS NULL OR dep.id IS NULL
UNION ALL SELECT 'service_doctor',count(*)
FROM "ServiceDoctor" x LEFT JOIN "Service" s ON s.id=x."serviceId" LEFT JOIN "Doctor" d ON d.id=x."doctorId"
WHERE s.id IS NULL OR d.id IS NULL
UNION ALL SELECT 'package_department',count(*)
FROM "PackageDepartment" x LEFT JOIN "Package" p ON p.id=x."packageId" LEFT JOIN "Department" d ON d.id=x."departmentId"
WHERE p.id IS NULL OR d.id IS NULL
UNION ALL SELECT 'package_lab_test',count(*)
FROM "PackageItem" x LEFT JOIN "Package" p ON p.id=x."packageId" LEFT JOIN "LabTest" t ON t.id=x."labTestId"
WHERE p.id IS NULL OR (x."labTestId" IS NOT NULL AND t.id IS NULL)
UNION ALL SELECT 'stock_batch_medicine',count(*)
FROM "StockBatch" x LEFT JOIN "Medicine" m ON m.id=x."medicineId" WHERE m.id IS NULL
UNION ALL SELECT 'faculty_department',count(*)
FROM "Faculty" x LEFT JOIN "CollegeDepartment" d ON d.id=x."departmentId" WHERE d.id IS NULL;

\echo 'Data-quality checks (expected: zero missing links after seeding)'
SELECT
  (SELECT count(*) FROM "Appointment" WHERE mock AND "doctorId" IS NULL) AS mock_appointments_without_doctor,
  (SELECT count(*) FROM "Package" p WHERE p.mock AND NOT EXISTS (SELECT 1 FROM "PackageItem" i WHERE i."packageId"=p.id)) AS mock_packages_without_items;

DO $seed_acceptance$
DECLARE
  failures text[] := ARRAY[]::text[];
BEGIN
  IF (SELECT count(*) FROM "Department" WHERE mock) <> 25 THEN
    failures := array_append(failures, 'mock departments must equal 25');
  END IF;
  IF (SELECT count(*) FROM "Doctor" WHERE mock) <> 60 THEN
    failures := array_append(failures, 'mock doctors must equal 60');
  END IF;
  IF (SELECT count(*) FROM "Service" WHERE mock) <> 120 THEN
    failures := array_append(failures, 'mock services must equal 120');
  END IF;
  IF (SELECT count(*) FROM "Package" WHERE mock) <> 40 THEN
    failures := array_append(failures, 'mock packages must equal 40');
  END IF;
  IF (SELECT count(*) FROM "LabTest" WHERE mock) <> 300 THEN
    failures := array_append(failures, 'mock lab tests must equal 300');
  END IF;
  IF (SELECT count(*) FROM "Medicine" WHERE mock) <> 600 THEN
    failures := array_append(failures, 'mock medicines must equal 600');
  END IF;
  IF (SELECT count(*) FROM "StockBatch" WHERE mock) <> 600 THEN
    failures := array_append(failures, 'mock medicine batches must equal 600');
  END IF;
  IF (SELECT count(*) FROM "Patient" WHERE mock) <> 200 THEN
    failures := array_append(failures, 'mock patients must equal 200');
  END IF;
  IF (SELECT count(*) FROM "Appointment" WHERE mock) <> 500 THEN
    failures := array_append(failures, 'mock appointments must equal 500');
  END IF;
  IF (SELECT count(*) FROM "PackageItem" i JOIN "Package" p ON p.id=i."packageId" WHERE p.mock) <> 320
     OR EXISTS (
       SELECT p.id
       FROM "Package" p
       LEFT JOIN "PackageItem" i ON i."packageId"=p.id
       WHERE p.mock
       GROUP BY p.id
       HAVING count(i.id) <> 8
     ) THEN
    failures := array_append(failures, 'each mock package must have its 8 seeded items');
  END IF;
  IF EXISTS (
    SELECT 1
    FROM "Appointment" a
    WHERE a.mock AND (
      a."doctorId" IS NULL OR NOT EXISTS (
        SELECT 1
        FROM "Doctor" d
        JOIN "DoctorDepartment" dd ON dd."doctorId"=d.id
        WHERE d.id=a."doctorId"
          AND d.mock
          AND dd."departmentId"=a."departmentId"
          AND dd."isPrimary" IS TRUE
      )
    )
  ) THEN
    failures := array_append(failures, 'each mock appointment must match its mock primary doctor department');
  END IF;

  IF cardinality(failures) > 0 THEN
    RAISE EXCEPTION 'Seed acceptance checks failed: %', array_to_string(failures, '; ');
  END IF;
  RAISE NOTICE 'Seed acceptance checks passed';
END
$seed_acceptance$;
