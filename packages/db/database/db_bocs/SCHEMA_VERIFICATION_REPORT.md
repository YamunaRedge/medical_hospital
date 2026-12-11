# Narayana Database Schema Verification Report

## Verification methodology

The generated file was compared against:

- `packages/db/prisma/schema.prisma`
- All 12 `migration.sql` files under `packages/db/prisma/migrations`
- `packages/db/prisma/migrations/migration_lock.toml`
- `packages/db/scripts/prisma.mjs`
- `packages/db/package.json`
- Database source and seed files
- Docker PostgreSQL initialisation scripts
- Docker Compose PostgreSQL configuration

A fresh, disposable PostgreSQL 16 database was used for runtime validation. The existing `nmh` development database was not reset or modified.

## Prisma-to-SQL comparison

| Verification | Result |
|---|---|
| Models represented | PASS |
| Tables represented | PASS |
| Columns represented | PASS |
| Primary keys represented | PASS |
| Foreign keys represented | PASS |
| Relationships represented | PASS |
| Enums represented | PASS |
| Unique indexes represented | PASS |
| Composite indexes represented | PASS |
| Trigram and full-text indexes represented | PASS |
| Nullable/default/native-type details represented | PASS |
| Cascade/restrict/set-null behaviours represented | PASS |

The live disposable database contains 116 tables, 1,307 columns, 191 foreign keys, 456 indexes, 217 unique indexes, 116 primary keys, and 64 enums.

## Migration-to-SQL comparison

All 12 migrations were analysed in chronological order. Migration-only objects not emitted by Prisma were added after the base datamodel SQL:

- Constraints and role/audit guard objects
- UHID sequence and full-text search indexes
- Delete and truncate protection
- Protected-row immutability
- M4 hard-delete, MOCK insert, and evidence-link guards
- Callback request constraints and protected-row triggers

Migration 5 through migration 12 fields and relationships that are now present in `schema.prisma` are included through the generated current-datamodel SQL.

## Runtime SQL validation

Status: PASS

- PostgreSQL: 16.15
- Validation database: disposable `nmh_schema_validation_4e4ed230`
- Schema creation: completed
- Table creation: completed
- Extension creation: completed
- Enum creation: completed
- Index creation: completed
- Foreign-key creation: completed
- Constraint creation: completed
- Function and trigger creation: completed
- Duplicate-object creation: none
- Missing foreign-key dependency: none
- Unindexed foreign keys: 0

## Object verification

| Object | Verification |
|---|---|
| Tables | 116 found; 116 Prisma models matched |
| Columns | 1,307 found |
| Foreign keys | 191 found; no unindexed foreign keys |
| Primary keys | 116 found |
| Unique indexes | 217 found |
| Check constraints | 160 found |
| Triggers | 201 found |
| Enums | 64 found |
| Sequences | 3 found |
| Extensions | `btree_gist` and `pg_trgm` found |
| Views | 0 found |
| Additional named guard functions | Audit, protected-row, immutable-mock, and MOCK-insert guards present |

## Missing objects

None identified.

## Mismatched objects

None identified.

## Unresolved differences

No unresolved Prisma, migration, or runtime SQL differences were identified.

Final verification status: PASS.
