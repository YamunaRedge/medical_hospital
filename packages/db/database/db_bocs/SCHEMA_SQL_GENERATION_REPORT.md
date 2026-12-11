# Schema SQL Generation Report

## Sources analysed

- `packages/db/prisma/schema.prisma`
- `packages/db/prisma/migrations/` (12 migrations)
- `packages/db/database/schema.db`
- `packages/db/prisma/migrations/migration_lock.toml`
- Database package scripts and source files
- Docker PostgreSQL initialisation script

## Generation methodology

`schema.sql` was generated independently from the current Prisma datamodel with `prisma migrate diff --from-empty --to-schema-datamodel`. Migration-only PostgreSQL objects were appended in dependency-safe sections:

- Constraints, least-privilege roles, audit guard functions/triggers
- UHID sequence and full-text search indexes
- Protected-row delete and truncate guards
- Protected MOCK immutability
- Milestone 4 evidence-link and MOCK-insert guards
- CallbackRequest constraints and protected-row triggers

This is executable SQL generation, not a copy or rename of `schema.db`.

## Final object totals

| Component | Total |
|---|---:|
| Tables | 116 |
| Columns | 1,307 |
| Foreign keys | 191 |
| Indexes | 456 |
| Unique indexes | 217 |
| Primary keys | 116 |
| Check constraints | 160 |
| Enums | 64 |
| Sequences | 3 |
| Triggers | 201 |
| Required extensions | 2 |
| Views | 0 |
| Unindexed foreign keys | 0 |

Additional objects include exclusion constraints, append-only audit guards, protected-row guards, MOCK-purge guards, least-privilege roles, and full-text/search indexes.

## Comparison with schema.db

The working `schema.db` has Git blob hash `da27c407395184aa0698376d1a0d719074f06e1f`, matching `HEAD:packages/db/database/schema.db`. It was not modified.

Both files produce the same live catalog totals on PostgreSQL 16:

| Component | schema.db baseline | schema.sql live result |
|---|---:|---:|
| Tables | 116 | 116 |
| Columns | 1,307 | 1,307 |
| Foreign keys | 191 | 191 |
| Indexes | 456 | 456 |
| Unique indexes | 217 | 217 |
| Enums | 64 | 64 |
| Primary keys | 116 | 116 |

## SQL and runtime validation

Status: PASS.

`schema.sql` was executed against a fresh disposable PostgreSQL 16 database named `nmh_milestone2_validation`. The database was created for validation, the file ran without SQL errors, all catalog checks passed, and the disposable database was dropped afterwards.

No existing development or production database was reset or modified.

Missing or mismatched objects: 0.

## Fresh NO-GO resolution validation

- Root `pnpm build`: PASS. Prisma generation completed without EPERM; API was started after generation and remained available for hospital-page prerender. Turbo reported 5 of 5 tasks successful.
- Prisma Client 6.19.3 generation: PASS.
- Prisma schema validation: PASS.
- Fresh disposable PostgreSQL 16 execution: PASS.
- Fresh catalog: 116 tables, 1,307 columns, 191 foreign keys, 456 indexes, 217 unique indexes, 64 enums, and 0 unindexed foreign keys.
- Migration drift integration test: PASS.
- Migration test database: 12 migrations applied; integration suite passed.
