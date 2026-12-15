# Narayana Hospital and Medical College Platform

This repository is a pnpm monorepo for:

- Express.js API: `apps/api`
- Hospital Website: `apps/web-hospital`
- Portal Admin: `apps/portal-admin`
- PostgreSQL schema, migrations and seed data: `packages/db`

The approved architecture uses JavaScript ES Modules, Express.js, PostgreSQL with `pg`, direct parameterized SQL, and local filesystem storage. Docker, Redis, MinIO, S3 and the legacy Fastify implementation are not required for local development.

## 1. Prerequisites

Install these on Windows:

| Software | Required version | Notes |
|---|---:|---|
| Node.js | 20.12 or newer | Node.js 22 is used in CI. |
| pnpm | 12.16.1 | The root `package.json` pins this package-manager version. |
| PostgreSQL | 16 or newer | PostgreSQL 16.15 and 18 are represented by the repository validation/setup artifacts. |
| Git | Current supported release | Used to clone and update the repository. |
| PowerShell | Windows PowerShell or PowerShell 7 | Run setup commands from PowerShell. |

Enable Corepack or install pnpm with the package-manager executable you already use:

```powershell
corepack enable
corepack prepare pnpm@12.16.1 --activate
pnpm --version
node --version
```

The local PostgreSQL Windows service must be running. Confirm it from PowerShell:

```powershell
Get-Service -Name postgresql*
```

If it is stopped, start the PostgreSQL service through Services or an elevated PowerShell session. Do not use Docker for the normal setup.

## 2. Clone the repository

```powershell
git clone <repository-url>
cd <repository-directory>
pnpm install --frozen-lockfile
```

The repository root is the directory containing `pnpm-workspace.yaml`, `package.json`, `apps/` and `packages/`.

## 3. Create PostgreSQL roles and database

Use an isolated local database name such as `nmh_dev`. The API uses a least-privilege login; migrations use a schema-owner login.

Open `psql` as your PostgreSQL administrator:

```powershell
& "C:\Program Files\PostgreSQL\16\bin\psql.exe" -U postgres -h localhost
```

Use the actual PostgreSQL installation path on the machine if it differs. The password prompt belongs to the local PostgreSQL administrator account.

In `psql`, create the database and local login roles. Replace every angle-bracket placeholder with a unique local password:

```sql
CREATE ROLE nmh LOGIN PASSWORD '<choose-a-local-schema-owner-password>';
CREATE ROLE nmh_app LOGIN PASSWORD '<choose-a-local-api-password>' INHERIT;
CREATE ROLE nmh_jobs LOGIN PASSWORD '<choose-a-local-jobs-password>' INHERIT false;

CREATE DATABASE nmh_dev OWNER nmh;
\q
```

The role purposes are:

- `nmh`: migration/schema owner
- `nmh_app`: Express API DML-only login
- `nmh_jobs`: maintenance and jobs login
- `nmh_app_role`: no-login data role created by migrations
- `nmh_maintenance`: no-login maintenance role created by migrations

Do not use `nmh_app` or `nmh_jobs` to run migrations. Do not configure the API to connect as `nmh`, a superuser, or a maintenance role.

After migrations complete, grant the login roles membership in the migration-created group roles:

```sql
\c nmh_dev
GRANT nmh_app_role TO nmh_app;
GRANT nmh_maintenance TO nmh_jobs;
\q
```

The membership grants may be rerun safely. `nmh_jobs` remains non-inheriting, while maintenance code can switch to `nmh_maintenance` for approved purge/retention operations.

## 4. Create the local `.env`

Create the root `.env` by copying the example:

```powershell
Copy-Item .env.example .env
```

Keep `.env` out of source control and choose local passwords. A normal first-time Express setup should contain at least:

```dotenv
NODE_ENV=development
LOG_LEVEL=info

API_HOST=127.0.0.1
API_PORT=4000
API_PUBLIC_URL=http://localhost:4000
API_INTERNAL_URL=http://localhost:4000
CORS_ORIGINS=http://localhost:3000,http://localhost:3110

DB_HOST=localhost
DB_PORT=5432
DB_NAME=nmh_dev
DB_USER=nmh_app
DB_PASSWORD=<choose-a-local-api-password>

DATABASE_URL=postgresql://nmh_app:<choose-a-local-api-password>@localhost:5432/nmh_dev?schema=public
MIGRATION_DATABASE_URL=postgresql://nmh:<choose-a-local-schema-owner-password>@localhost:5432/nmh_dev?schema=public
JOBS_DATABASE_URL=postgresql://nmh_jobs:<choose-a-local-jobs-password>@localhost:5432/nmh_dev?schema=public

JWT_SECRET=<local-random-value>
JWT_REFRESH_SECRET=<different-local-random-value>
JWT_ACCESS_EXPIRES_IN=15m
JWT_REFRESH_EXPIRES_IN=30d

STORAGE_TYPE=local
LOCAL_STORAGE_PATH=./nmh_uploads
MAX_FILE_SIZE=52428800

FIELD_ENCRYPTION_KEY=<base64-of-32-random-bytes>
FIELD_ENCRYPTION_KEY_ID=dev-1
SEED_DEMO_PASSWORD=<choose-an-optional-local-demo-password>
```

Generate local random values without writing them into repository files:

```powershell
$bytes = New-Object byte[] 32
[Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
[Convert]::ToBase64String($bytes)
```

Run the command again for each independent secret. A separate Node.js command can generate hex secrets:

```powershell
node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"
```

The Express server reads these root `.env` keys as configured in `apps/api/src/express-server.ts` and `apps/api/src/config/env.ts`.

The Next.js apps read `API_PUBLIC_URL` or `API_INTERNAL_URL` from the same root `.env`. They proxy browser requests through `/v1`, `/nmh_uploads` and `/assets` to the API.

## 5. First-time database setup

For a new or existing development database, Prisma migration history is the normal first-time setup mechanism. `schema.sql` is a consolidated reference snapshot; it is not an additional migration step that should be applied on top of `migrate deploy`.

### 5.1 Apply migrations

Verify the migration connection and migration status:

```powershell
pnpm db:status
```

The first run may report that migrations have not been applied. Apply every migration in chronological folder order:

```powershell
pnpm db:migrate
```

The command uses `MIGRATION_DATABASE_URL` and runs:

```text
node scripts/prisma.mjs migrate deploy
```

The wrapper forces `DATABASE_URL` to the migration-owner URL. The migration files are under:

```text
packages/db/prisma/migrations/
```

The latest migration folder is identified by the highest chronological folder name. At the time of this guide, it is:

```text
20261112000000_book_test_contact
```

Confirm the latest folder after every repository update:

```powershell
Get-ChildItem packages/db/prisma/migrations -Directory |
  Sort-Object Name |
  Select-Object -ExpandProperty Name
```

Then rerun:

```powershell
pnpm db:status
```

The migration status command must report the migrations as applied.

### 5.2 Apply login-role memberships

Connect as the PostgreSQL administrator and grant the migration-created group roles:

```powershell
& "C:\Program Files\PostgreSQL\16\bin\psql.exe" -U postgres -h localhost -d nmh_dev
```

```sql
GRANT nmh_app_role TO nmh_app;
GRANT nmh_maintenance TO nmh_jobs;
\q
```

The API will not gain maintenance privileges from `nmh_app`.

### 5.3 Optional: load mock/local demo data

Mock seeding is for an isolated local development database only. The seed routine is expected to purge existing mock rows and then insert a local sample dataset. Do not run it against a database containing real or approved production data.

After migrations and role memberships:

```powershell
pnpm db:seed
```

This command:

- Uses `MIGRATION_DATABASE_URL`
- Purges existing mock rows
- Inserts the local mock dataset
- Applies local photos where available
- Creates local demo staff accounts

Some of the seed environment fields, including `FIELD_ENCRYPTION_KEY` and `FIELD_ENCRYPTION_KEY_ID`, are required. The seed refuses `NODE_ENV=production`.

For staff accounts only, after the API has started once and synchronized database roles:

```powershell
pnpm db:seed:staff
```

The seed files execute in this conceptual order:

```text
00 reference data
01 public settings
02 website pages
03 departments
05 demo users
04 hospital data
06 college data
07 mock patients and appointments
```

The SQL master entrypoint is `packages/db/database/master_seed.sql`. The TypeScript command `pnpm db:seed` is the preferred cross-platform seed path.

The guarded PowerShell seed helper `scripts/seed-local.ps1` requires a database-role owner, explicit `-Execute`, and a pre-seed backup. It hardcodes the PostgreSQL 18 binary directory and `nmh_dev` database, so use it only when those paths and database names match the local machine and the operator has reviewed the seed. It should not be used against an existing real-data database.

### 5.4 About `schema.sql`

The consolidated SQL snapshot is:

```text
packages/db/database/schema.sql
```

It contains the current datamodel, migration-only objects, extensions, roles, constraints and guards. It is useful for:

- Creating a fresh disposable database for SQL-level validation
- Reviewing or auditing the complete approved current schema
- Rebuilding a throwaway environment where migration replay is intentionally not being tested

Do not execute `schema.sql` into an existing database and then run migrations as if it were a first migration. That can create tables and objects before Prisma's migration ledger has recorded their migrations.

For a schema-only validation database, a DBA may create a disposable database and run:

```powershell
& "C:\Program Files\PostgreSQL\16\bin\psql.exe" `
  -U nmh -h localhost -d <disposable-database-name> `
  -X -v ON_ERROR_STOP=1 -f packages/db/database/schema.sql
```

Use a database name that cannot be confused with `nmh_dev` or a production database. The `<disposable-database-name>` must be created first by a PostgreSQL administrator.

## 6. Keeping migration history and `schema.sql` consistent

Prisma migration history is the source of truth for every applied change:

```text
packages/db/prisma/schema.prisma
packages/db/prisma/migrations/*/migration.sql
packages/db/prisma/migrations/migration_lock.toml
```

When an approved schema change is introduced:

1. Modify the Prisma datamodel if models change.
2. Add a new chronologically named folder under `packages/db/prisma/migrations`.
3. Put only that migration's SQL in the new `migration.sql`.
4. Update `schema.sql` to reflect the complete approved resulting schema.
5. Preserve every older migration folder; do not rewrite, rename or delete applied migration history.
6. Apply and test it with `pnpm db:migrate`.

Before handover or release, verify:

```powershell
pnpm db:status
pnpm --filter @nmh/db test
pnpm --filter @nmh/db test:integration
```

The database package already contains schema-rule and integration tests, including migration-drift checks. `test:integration` creates or uses an isolated `<database-name>_test` database and applies migrations through `scripts/with-test-db.mjs`; it is not a command for `nmh_dev`.

The repository documents expected schema totals and SQL consistency in:

```text
packages/db/database/db_bocs/SCHEMA_SQL_GENERATION_REPORT.md
packages/db/database/db_bocs/SCHEMA_VERIFICATION_REPORT.md
packages/db/database/db_bocs/SCHEMA_ANALYSIS_REPORT.md
```

Do not replace migrations with a one-time rewrite of `schema.sql`. Do not remove migration folders merely because `schema.sql` already contains their final result.

## 7. Subsequent migrations

When pulling an updated branch:

```powershell
pnpm install --frozen-lockfile
pnpm db:status
pnpm db:migrate
pnpm db:status
```

Do not run `pnpm db:reset`. Do not rerun `schema.sql` against an existing database unless the repository owner explicitly instructs it for a disposable database. Do not run seed/purge commands against a database with real data.

For an operator-authored backup before migrations:

```powershell
& "C:\Program Files\PostgreSQL\16\bin\pg_dump.exe" `
  -h localhost -p 5432 -U nmh -d nmh_dev -F c `
  -f <absolute-path-outside-the-repository>.dump
```

The backup destination must be outside the repository and source-controlled folders.

## 8. Install and start the backend

Install the monorepo dependencies:

```powershell
pnpm install --frozen-lockfile
```

Start only the Express API:

```powershell
pnpm dev:local:api
```

The API listens on `http://127.0.0.1:4000` by default and reads local uploads from `./nmh_uploads` relative to `apps/api`.

Startup creates or ensures the local upload directory. It does not create or migrate the database and does not run seeds.

## 9. Start the Hospital Website

Start the Hospital Website on port `3000`:

```powershell
pnpm dev:local:hospital
```

The compatibility alias is also available:

```powershell
pnpm dev:local:web
```

The website reads `API_PUBLIC_URL` or `API_INTERNAL_URL` and proxies the API through:

- `http://localhost:3000/v1/...`
- `http://localhost:3000/nmh_uploads/...`
- `http://localhost:3000/assets/...`

## 10. Start Portal Admin

Start the admin portal on port `3110`:

```powershell
pnpm dev:local:admin
```

Portal Admin is mounted at `/admin` and proxies staff API calls through `/v1`. The Next.js configuration requires `API_PUBLIC_URL` or `API_INTERNAL_URL` to point to the Express API.

## 11. Start everything

From the repository root:

```powershell
pnpm dev:local
```

This starts the API, Hospital Website and Portal Admin in parallel.

## 12. Local URLs and health checks

| Service | URL |
|---|---|
| Express API | http://localhost:4000 |
| API liveness | http://localhost:4000/healthz |
| API readiness | http://localhost:4000/readyz |
| API health route | http://localhost:4000/v1/health |
| OpenAPI JSON | http://localhost:4000/openapi.json |
| Public banners | http://localhost:4000/v1/public/banners |
| Hospital Website Telugu | http://localhost:3000/te |
| Hospital Website English | http://localhost:3000/en |
| Portal Admin | http://localhost:3110/admin |
| Portal Admin sign-in | http://localhost:3110/admin/login |
| PostgreSQL | localhost:5432 |

Example readiness checks:

```powershell
Invoke-RestMethod http://localhost:4000/healthz
Invoke-RestMethod http://localhost:4000/readyz
Invoke-RestMethod "http://localhost:4000/v1/public/banners?placement=popup.poster"
```

Public banner results require a database row with `status = published` and an active start/end date. A `{"items":[]}` result is valid when no banner is published.

## 13. Development checks

Run from the repository root:

```powershell
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

Run package-specific checks:

```powershell
pnpm --filter @nmh/api typecheck
pnpm --filter @nmh/api test
pnpm --filter @nmh/api build

pnpm --filter @nmh/portal-admin typecheck
pnpm --filter @nmh/portal-admin test
pnpm --filter @nmh/portal-admin build

pnpm --filter @nmh/web-hospital typecheck
pnpm --filter @nmh/web-hospital test
pnpm --filter @nmh/web-hospital build
```

## 14. Troubleshooting

### PostgreSQL service is unavailable

```powershell
Get-Service -Name postgresql*
Test-NetConnection localhost -Port 5432
```

Confirm the service is running and that the database name, host and port in `.env` match the PostgreSQL installation.

### API reports database not configured

Confirm that all of these are set:

```text
DB_HOST
DB_PORT
DB_NAME
DB_USER
DB_PASSWORD
```

The Express runtime reads these settings from its process environment (or the root `.env` locally). On Render, set them on the `nmh-api` service or link an Environment Group containing them. `MIGRATION_DATABASE_URL` is intentionally excluded from Express runtime configuration; having only that migration-owner URL does not create an API pool.

Alternatively, configure `DATABASE_URL`. Complete individual `DB_*` values take precedence over `DATABASE_URL`; if they are incomplete, the URL is used. Empty values are treated as missing, and `DB_PORT` must be an integer from 1 through 65535. Startup logs report presence/validity flags and connection state, never the values.

### Migration status is blocked or a migration is pending

```powershell
pnpm db:status
pnpm db:migrate
```

Migrations use `MIGRATION_DATABASE_URL` and must run as `nmh`, not `nmh_app`. Do not bypass a migration failure by running `schema.sql` or `db:reset`.

### Permission denied for a table or sequence

This usually means the migration-created memberships were not applied:

```sql
GRANT nmh_app_role TO nmh_app;
GRANT nmh_maintenance TO nmh_jobs;
```

Do not grant broad DDL or superuser privileges to `nmh_app`.

### Port already in use

```powershell
Get-NetTCPConnection -LocalPort 4000,3000,3110 -State Listen |
  Select-Object LocalAddress,LocalPort,OwningProcess
```

Stop the specific process responsible, or configure a different port and matching frontend/API URLs. Do not terminate a process by name.

### Frontend cannot reach the API

Confirm:

1. `http://localhost:4000/healthz` responds.
2. `API_PUBLIC_URL` is `http://localhost:4000`.
3. The API and frontend processes are not bound to conflicting ports.
4. The Next.js rewrite configuration is loaded after `.env` is changed.

Restart the relevant Next.js process after changing root `.env` values.

### Uploaded images do not appear

Confirm:

- `STORAGE_TYPE=local`
- `LOCAL_STORAGE_PATH=./nmh_uploads`
- The API process can write to `apps/api/nmh_uploads`
- The image file remains under the API local upload root
- The public banner row is published and within its optional start/end schedule

The Hospital Website resolves local banner files through `/nmh_uploads/...`. Missing files in known upload folders now fall back to mapped repository images under `assets/`; this does not restore the original upload or make local uploads persistent. On Render Free, successful upload metadata does not prove that the local file will survive a restart, redeploy or instance replacement.

### Seed command fails

Check:

- `NODE_ENV` is not `production`
- `MIGRATION_DATABASE_URL` is set
- `JOBS_DATABASE_URL` is set
- `FIELD_ENCRYPTION_KEY` is valid base64 for exactly 32 bytes
- The database has already received all migrations
- The database role is only used for an isolated local database

The TypeScript seed can replace mock records; it is not intended for databases containing real records.

### Sign-in credentials

An existing database may have its own approved staff account. Mock staff accounts are not guaranteed to exist unless `pnpm db:seed` or `pnpm db:seed:staff` is run in an isolated local database.

Never place real passwords or production credentials in `.env.example`, README examples or source control.

## 15. Repository layout

```text
apps/api                 Express API
apps/web-hospital        Hospital Next.js application
apps/portal-admin        Portal Admin Next.js application
packages/contracts       Shared Zod contracts
packages/db              Prisma schema, migrations, SQL schema and seeds
packages/sdk             Generated API client
packages/ui              Shared public-site UI components
scripts/                 SQL/test/setup helper scripts
```

## 16. Handover checklist

Before handing the project to another developer:

1. Confirm Node.js and pnpm versions.
2. Confirm PostgreSQL is installed and running.
3. Create `nmh_dev`, `nmh`, `nmh_app` and `nmh_jobs` locally.
4. Copy `.env.example` to `.env` and replace placeholders.
5. Run `pnpm install --frozen-lockfile`.
6. Run `pnpm db:status`, then `pnpm db:migrate`.
7. Apply the two login-role grants.
8. Optionally run `pnpm db:seed` in the isolated development database.
9. Start the API and both frontends.
10. Verify `/healthz`, `/readyz`, the Hospital Website and Portal Admin.
11. Review database and application logs for role or migration failures.

## 17. Render deployment

Render is manually configured (there is no `render.yaml`) from the repository root and the `yamuna` branch. The current deployment already has the `nmh-api`, `nmh-hospital`, `nmh-admin` and `nmh-db` services; do not create replacements or change dashboard settings until the exact changes have been reviewed and approved. Keep secret values only in Render's environment settings or the local `.env`; never put them in this README or commit them.

### 17.1 Current services and free limits

The public services are:

| Service | Public URL |
|---|---|
| API | https://nmh-api-ymls.onrender.com |
| Hospital | https://nmh-hospital.onrender.com |
| Admin | https://nmh-admin.onrender.com/admin/login |

The database is `nmh_dev_3uqm` (PostgreSQL 18.7). The dashboard showed it on Free with an expiry date of **January 13, 2027**, checked December 15, 2026. Recheck that date and status in Render before any database operation; Free PostgreSQL is temporary and must not be treated as permanent.

Render's Free-plan documentation lists **750 Free instance hours per workspace per calendar month**, shared by all Free web services. Three continuously running services would need roughly 2,190 hours in a typical month, so all three cannot stay continuously awake within that pool. Free services spin down after 15 minutes without inbound traffic; a cold start can take about a minute. Exhausting the instance-hour allowance suspends Free web services until the next month. Bandwidth and build-pipeline usage are also limited; review the live included-usage dashboard and configure a **$0 workspace spend limit** to avoid paid overages. See [Render Free limitations](https://render.com/docs/free) and [Render pricing](https://render.com/pricing).

The expected service cost is **$0/month only while every resource remains Free and within its allowance**. No paid service, persistent disk, worker, cron job, or external storage is part of this configuration.

### 17.2 Service build and start commands

Use the existing services, root directory and Node runtime. These are the commands the dashboard should contain:

| Service | Build command | Start command |
|---|---|---|
| `nmh-api` | `pnpm install --frozen-lockfile && pnpm --filter @nmh/api run build` | `pnpm --filter @nmh/api run start:express` |
| `nmh-hospital` | `pnpm install --frozen-lockfile && pnpm --filter @nmh/web-hospital run build` | `pnpm --filter @nmh/web-hospital run start` |
| `nmh-admin` | `pnpm install --frozen-lockfile && pnpm --filter @nmh/portal-admin run build` | `pnpm --filter @nmh/portal-admin run start` |

The API uses Render's `PORT` and binds to `0.0.0.0`. Hospital's `next start` honors `PORT`; Admin's start launcher honors `PORT` and uses `3110` only when it is absent (preserving the local Admin port). Render injects `RENDER=true`; do not set it manually.

### 17.3 Environment settings to review manually

Set these names in each service's **Environment** tab. Copy database and secret values from their approved source; never print them in logs, reports or chat.

| Service | Variable | Required value or purpose |
|---|---|---|
| API | `NODE_ENV` | `production` |
| API | `API_HOST` | `0.0.0.0` (the Render runtime also enforces this binding) |
| API | `API_PUBLIC_URL` | `https://nmh-api-ymls.onrender.com` |
| API | `CORS_ORIGINS` | `https://nmh-hospital.onrender.com,https://nmh-admin.onrender.com` |
| API | `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` | Runtime connection for the least-privilege `nmh_app` role; alternatively use the existing complete `DB_*` configuration. |
| API | `JWT_SECRET`, `JWT_REFRESH_SECRET` | Existing independently generated authentication secrets; do not replace them as part of this change. |
| API | `FIELD_ENCRYPTION_KEY`, `FIELD_ENCRYPTION_KEY_ID` | Existing field-encryption key and its identifier; do not replace them. |
| API | `LOCAL_STORAGE_PATH` | `./nmh_uploads`; ephemeral on Render Free. |
| Hospital | `API_PUBLIC_URL` | `https://nmh-api-ymls.onrender.com`; production builds use this public HTTPS URL rather than private routing. |
| Hospital | `PUBLIC_HOSPITAL_URL` | `https://nmh-hospital.onrender.com`; required for sitemap, robots and canonical metadata. |
| Hospital | `SESSION_SECRET` | The exact same existing secret as the API where server-side signing is used. Do not invent or expose a new value. |
| Admin | `API_PUBLIC_URL` | `https://nmh-api-ymls.onrender.com`; production builds use this public HTTPS URL. |

`PORT` is supplied by Render; do not hardcode a production port. The Hospital and Admin applications do not need `API_INTERNAL_URL` on this Free configuration. The code ignores it on Render and fails the build if `API_PUBLIC_URL` is missing, invalid or not public HTTPS.

`PUBLIC_COLLEGE_URL`, `PUBLIC_PATIENT_PORTAL_URL`, `NEXT_PUBLIC_PATIENT_PORTAL_URL` and `PUBLIC_REFERRER_PORTAL_URL` are optional external app destinations. Since those services are not part of this three-service deployment, leave them unset rather than pointing to localhost or a nonexistent Render service. Their dependent links are omitted in the hosted demo; the local `.env.example` defaults remain available for local development.

Do not delete existing `MIGRATION_DATABASE_URL` or `JOBS_DATABASE_URL` settings from Render as part of this configuration change. The Express entry point excludes them from its runtime environment, but remove dashboard variables only after a separate review of every consumer and approval.

### 17.4 Database migration and seed safety

The runtime API uses only the `nmh_app` credentials. `MIGRATION_DATABASE_URL` belongs to the schema-owner migration context; `JOBS_DATABASE_URL` belongs to the jobs role. Do not put either in the API's runtime database fields or use one as a seed credential. Local and hosted database targets must be set and verified separately.

Render Free has no shell or one-off jobs. Do not run `schema.sql` against an initialized database, and do not run `master_seed.sql`, `pnpm db:seed` or `pnpm db:seed:staff` against the hosted database. A separate catalog-only demo seed is prepared at `apps/api/scripts/seed-demo-catalog.ts`; it uses only the approved mock catalog vocabulary and poster content, marks every inserted row as mock, and never reads the existing `apps/api/nmh_uploads` files. It reuses the approved diabetes poster as a mainbar banner and uses repository image fallbacks. The local database currently has zero package items while the SQL source intends 320; the isolated demo seed prepares 40 packages with 8 items each without copying local database rows.

The script has no implicit database URL fallback and does not load `.env` files. It requires `NMH_CATALOG_TARGET=render-free-demo`, `NMH_CATALOG_SEED_DATABASE_URL` (TLS, a `*.render.com` PostgreSQL host, login `nmh_catalog_seed` and database path `nmh_dev_3uqm`) and confirms `current_database() = nmh_dev_3uqm`, `current_user = nmh_catalog_seed`, and the latest Prisma migration. It refuses local/IP hosts and other database names. The seed role must be separately provisioned with only the catalog-table read/insert/update grants needed by this script and read-only access to `_prisma_migrations`; it receives no DDL or delete access. With no arguments, the script performs catalog writes inside one transaction and rolls them back. `--execute` commits the same reviewed data. The separate `--rollback` path previews exact `nmh_demo_*` rows using `NMH_CATALOG_ROLLBACK_DATABASE_URL` (a separately configured `nmh_jobs` connection); `--rollback --confirm-rollback` commits deletion only after assuming `nmh_maintenance`. The rollback path does not fall back to `JOBS_DATABASE_URL`. Neither a seed role nor a rollback credential/grant is created by the script. Production use remains blocked until you review the code and approve provisioning/use of those credentials. No migration or seed has been run.

For any future approved operation, use the local Windows machine with the dedicated hosted credential stored only in the local process environment, run the default dry-run and review its count report first, then obtain approval before `--execute`. After an approved execution, verify public catalog endpoints and the exact database counts. Do not use the local `.env` migration URL as a hosted target or let a production command fall back to local credentials. The catalog seed is not part of any service startup command.

### 17.5 Images and background-dependent features

The API stores local uploads under `apps/api/nmh_uploads`. That behavior remains unchanged on Windows. Render Free has an ephemeral filesystem: new Admin uploads can disappear after sleep, restart, redeploy or instance replacement. Keep repository static images as the fallback; a fallback does not restore an uploaded file. Do not use localhost URLs or Windows file paths in hosted image links.

| Feature | Current local behavior | Render Free demo |
|---|---|---|
| Public queue SSE | Exposed by the Express API; polls PostgreSQL while a client is connected. | Available through the Express service, subject to sleeping/restarts and one-instance limits. |
| Staff alert SSE | Implemented in the separate Fastify route set, not the Express entry point. | Not exposed by the current `start:express` service. |
| Outbox relay, Redis stream consumers and BullMQ notifications | Worker code exists but is not started by `pnpm dev:local`; it requires separate worker configuration, Redis and the jobs DB role. | Not processed; no Free worker or Redis/BullMQ service is being added. |
| Scheduled jobs | Worker-side implementation; not started by the three-service local command. | Not scheduled on Render Free. |

No queue or worker has been silently removed or replaced. A bounded PostgreSQL request-driven alternative could be designed for selected demo actions, but none exists now and it would not replace scheduled delivery or cross-instance queue guarantees. Do not treat worker-dependent notifications or scheduled tasks as available in the hosted demo.

### 17.6 Health checks and manual deployment steps

Set Render health-check paths to `/healthz` for the API, `/en` for Hospital and `/admin/login` for Admin. Use these read-only checks after an approved deploy:

```text
https://nmh-api-ymls.onrender.com/healthz
https://nmh-api-ymls.onrender.com/readyz
https://nmh-api-ymls.onrender.com/openapi.json
https://nmh-hospital.onrender.com/te
https://nmh-hospital.onrender.com/en
https://nmh-admin.onrender.com/admin/login
```

`/readyz` verifies a database connection with `SELECT 1`; it does not identify which database is connected. Do not treat readiness as proof of the database target. An HTTP 200 login page is not authentication verification; sign in using an approved account and inspect browser network/console errors. Verify image URLs separately from their JSON API responses.

Only after reviewing the local diff and approving a release: publish the reviewed changes to the `yamuna` deployment branch, select that branch in each existing Render service, and trigger deploys. This work does not change dashboard settings, run migrations/seeds, deploy, commit or push.

### 17.7 Render Free limitations

Free web services sleep when idle and cold-start on the next request. The Free PostgreSQL database expires on the date shown in the dashboard and must be backed up/migrated before expiry. Free services have no persistent disk: files written to `apps/api/nmh_uploads` may disappear after restart, redeploy or instance replacement. The API serves mapped repository assets as fallbacks when known upload files are missing, but that is not durable storage and does not restore the original file. Do not treat an upload API success response as proof of long-term persistence.
