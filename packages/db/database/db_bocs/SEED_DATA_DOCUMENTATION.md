# PostgreSQL SQL Seed Guide

The source of truth is `schema.sql` and `prisma/schema.prisma`. The SQL seed files are repeatable and mark their demo records with `mock = true`.

## Prerequisites

- Start PostgreSQL 16 and apply migrations.
- Do not execute `schema.sql` repeatedly on an existing database.
- Run commands from `C:\Users\RTEAM\nmh`.

## 1. Create the local database

```powershell
& "C:\Program Files\PostgreSQL\18\bin\createdb.exe" `
  -h localhost -p 5432 -U postgres nmh_dev
```

Use this command only if `nmh_dev` does not already exist.

## 2. Execute the schema

```powershell
& "C:\Program Files\PostgreSQL\18\bin\psql.exe" `
  -h localhost -p 5432 -U postgres -d nmh_dev `
  -v ON_ERROR_STOP=1 `
  -f "C:\Users\RTEAM\nmh\packages\db\database\schema.sql"
```

## 3. Run the complete master seed

```powershell
& "C:\Program Files\PostgreSQL\18\bin\psql.exe" `
  -h localhost -p 5432 -U postgres -d nmh_dev `
  -P pager=off `
  -v ON_ERROR_STOP=1 `
  -f "C:\Users\RTEAM\nmh\packages\db\database\master_seed.sql"
```

The master file includes the seed files in dependency order. It stops on SQL errors and reports the category and final mock-row summary.
It disables the psql pager and sets the client encoding to UTF-8 before including Telugu seed files. `-P pager=off` also disables the pager from the command line.

## 4. Save timestamped output

```powershell
$log = "C:\Users\RTEAM\nmh\packages\db\database\logs\seed_$(Get-Date -Format 'yyyyMMdd_HHmmss').log"

& "C:\Program Files\PostgreSQL\18\bin\psql.exe" `
  -h localhost -p 5432 -U postgres -d nmh_dev `
  -P pager=off `
  -v ON_ERROR_STOP=1 `
  -f "C:\Users\RTEAM\nmh\packages\db\database\master_seed.sql" `
  2>&1 | Tee-Object -FilePath $log

if ($LASTEXITCODE -ne 0) {
  Write-Error "Database seed failed. Check $log"
}
```

PowerShell's native program exit code is in `$LASTEXITCODE`; `Tee-Object` should be followed by the explicit check above.

## 5. Existing seed commands

| Command | Purpose |
|---|---|
| `pnpm db:seed` | Existing complete Prisma/MinIO seed |
| `pnpm db:seed:pages` | Refresh public pages and settings |
| `pnpm db:seed:staff` | Add missing demo staff |
| `pnpm db:seed:photos` | Continue using the existing MinIO photo implementation |
| `pnpm db:status` | Existing migration status |
| `pnpm db:purge-mock` | Existing safe mock purge |

## 6. Individual SQL files

Run from the project root. Every file is independently repeatable and assumes the verified schema has been applied.

```powershell
$psql = "C:\Program Files\PostgreSQL\18\bin\psql.exe"

& $psql -h localhost -p 5432 -U postgres -d nmh_dev -v ON_ERROR_STOP=1 -f "C:\Users\RTEAM\nmh\packages\db\database\seed\00_seed_reference_data.sql"
& $psql -h localhost -p 5432 -U postgres -d nmh_dev -v ON_ERROR_STOP=1 -f "C:\Users\RTEAM\nmh\packages\db\database\seed\01_seed_public_settings.sql"
& $psql -h localhost -p 5432 -U postgres -d nmh_dev -v ON_ERROR_STOP=1 -f "C:\Users\RTEAM\nmh\packages\db\database\seed\02_seed_pages.sql"
& $psql -h localhost -p 5432 -U postgres -d nmh_dev -v ON_ERROR_STOP=1 -f "C:\Users\RTEAM\nmh\packages\db\database\seed\03_seed_departments.sql"
& $psql -h localhost -p 5432 -U postgres -d nmh_dev -v ON_ERROR_STOP=1 -f "C:\Users\RTEAM\nmh\packages\db\database\seed\05_seed_demo_users.sql"
& $psql -h localhost -p 5432 -U postgres -d nmh_dev -v ON_ERROR_STOP=1 -f "C:\Users\RTEAM\nmh\packages\db\database\seed\04_seed_hospital_data.sql"
& $psql -h localhost -p 5432 -U postgres -d nmh_dev -v ON_ERROR_STOP=1 -f "C:\Users\RTEAM\nmh\packages\db\database\seed\06_seed_college_data.sql"
& $psql -h localhost -p 5432 -U postgres -d nmh_dev -v ON_ERROR_STOP=1 -f "C:\Users\RTEAM\nmh\packages\db\database\seed\07_seed_mock_dataset.sql"
```

Prerequisites: run `00` for roles before `05`; run `03` before `04`, `06`, and `07`.

## 7. Verify seeded data

```sql
SELECT count(*) FROM "Department";
SELECT count(*) FROM "Doctor";
SELECT count(*) FROM "User";
SELECT count(*) FROM "User" WHERE mock;
SELECT count(*) FROM "Patient";
SELECT count(*) FROM "Appointment";
SELECT count(*) FROM "Page";
SELECT count(*) FROM "Service";
SELECT count(*) FROM "CollegeDepartment";
SELECT count(*) FROM "Faculty";
SELECT count(*) FROM "Course";
SELECT count(*) FROM "LabTest";
SELECT count(*) FROM "Medicine";
```

Duplicate checks:

```sql
SELECT email,count(*) FROM "User" WHERE email IS NOT NULL GROUP BY email HAVING count(*)>1;
SELECT username,count(*) FROM "User" WHERE username IS NOT NULL GROUP BY username HAVING count(*)>1;
SELECT slug,count(*) FROM "Department" GROUP BY slug HAVING count(*)>1;
SELECT slug,count(*) FROM "Doctor" GROUP BY slug HAVING count(*)>1;
```

Orphan checks:

```sql
SELECT a.* FROM "Appointment" a
LEFT JOIN "Patient" p ON p.id=a."patientId"
WHERE p.id IS NULL;
SELECT dd.* FROM "DoctorDepartment" dd
LEFT JOIN "Doctor" d ON d.id=dd."doctorId"
LEFT JOIN "Department" dep ON dep.id=dd."departmentId"
WHERE d.id IS NULL OR dep.id IS NULL;
```

Mock counts:

```sql
SELECT count(*) AS mock_departments FROM "Department" WHERE mock;
SELECT count(*) AS mock_doctors FROM "Doctor" WHERE mock;
SELECT count(*) AS mock_patients FROM "Patient" WHERE mock;
SELECT count(*) AS mock_appointments FROM "Appointment" WHERE mock;
```

## 8. Safe mock cleanup

This is destructive only for rows explicitly marked `mock = true`. Run only on a disposable database.

```powershell
& "C:\Program Files\PostgreSQL\18\bin\psql.exe" `
  -h localhost -p 5432 -U postgres -d nmh_dev `
  -P pager=off `
  -v ON_ERROR_STOP=1 `
  -f "C:\Users\RTEAM\nmh\packages\db\database\cleanup\purge_mock_data.sql"
```

`-P pager=off` prevents psql from pausing at `-- More --`; the SQL file also disables the pager itself. The script commits before printing its final success message. Role and permission reference records are not deleted. For normal local cleanup, `pnpm db:purge-mock` additionally preserves referenced mock rows and removes their MinIO objects.

Run the read-only verification report afterward:

```powershell
& "C:\Program Files\PostgreSQL\18\bin\psql.exe" `
  -h localhost -p 5432 -U postgres -d nmh_dev `
  -P pager=off `
  -v ON_ERROR_STOP=1 `
  -f "C:\Users\RTEAM\nmh\packages\db\database\verify_seed.sql"
```
