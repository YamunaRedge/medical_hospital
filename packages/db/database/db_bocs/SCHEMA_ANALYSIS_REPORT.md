# Narayana Database Schema Analysis Report

## Scope and source

This analysis used the current Prisma datamodel, all 12 migration directories and SQL files, Prisma configuration, database package scripts, database source files, seed implementation, migration guards, and PostgreSQL initialisation scripts.

No existing source or migration file was modified.

## Existing database architecture

- Database platform: PostgreSQL 16
- Docker image: `postgres:16.15-alpine3.24`
- Prisma ORM: `6.19.3`
- Prisma Client: `6.19.3`
- Prisma provider: `postgresql`
- Datasource environment variable: `DATABASE_URL`
- Migration owner environment variable: `MIGRATION_DATABASE_URL`
- Workers and maintenance environment variable: `JOBS_DATABASE_URL`
- Schema location: `packages/db/prisma/schema.prisma`
- Migration lock provider: `postgresql`
- Required extensions: `pg_trgm`, `btree_gist`
- Naming convention: PascalCase Prisma models, PostgreSQL table names matching Prisma model names, text IDs, UTC `TIMESTAMP(3)`, integer paise money fields, and mapped native types from Prisma attributes

## Prisma configuration

The generator is `prisma-client-js`. The datasource uses PostgreSQL and declares `pg_trgm` and `btree_gist`. Migration execution is run through `scripts/prisma.mjs`, which forces `DATABASE_URL` to `MIGRATION_DATABASE_URL` and executes the Prisma CLI as the schema owner.

The application login uses `DATABASE_URL` and least-privilege role `nmh_app`; worker and maintenance jobs use `JOBS_DATABASE_URL` and `nmh_jobs`.

## Final object totals

| Object | Total |
|---|---:|
| Prisma models / database tables | 116 |
| Database columns | 1,307 |
| Prisma enums | 64 |
| Foreign keys | 191 |
| PostgreSQL indexes | 456 |
| Unique indexes | 217 |
| Primary-key constraints | 116 |
| Check constraints | 160 |
| Migrations analysed | 12 |
| PostgreSQL sequences | 3 |
| PostgreSQL triggers | 201 |
| PostgreSQL extensions | 2 |
| Views | 0 |

## Module-wise database breakdown

The schema is organised in the following database modules:

- Identity and authentication: users, roles, permissions, sessions, login attempts, OTP, TOTP, and auth exchange
- Files and idempotency
- Patients, family links, consent, data requests, and scheme cards
- Catalog, media, departments, doctors, schedules, leaves, services, packages, tests, schemes, FAQs, banners, gallery, camps, jobs, testimonials, accreditations, pages, and content versions
- Appointments, waitlists, queues, and queue statistics
- Visits, consultation notes, clinical orders, prescriptions, and follow-ups
- Laboratory orders, samples, results, reports, and consumables
- Pharmacy catalogue, stock batches, stock movements, orders, substitutions
- Billing, payments, refunds, receipts, claims, and cash closes
- Lab/pharmacy carts and store orders
- Ambulance, referrals, feedback, and complaints
- College departments, faculty, courses, intakes, enquiries, applications, notices, events, and alumni
- Blood stock, donor registration, and blood requests
- Notifications and notification preferences
- Audit, outbox, processed events, and dead letters
- Analytics rollups and search synonyms
- Settings and feature flags

## Additional PostgreSQL objects

- `pg_trgm` and `btree_gist` extensions
- Patient UHID sequence
- Full-text GIN indexes for departments, doctors, services, lab tests, and FAQs
- Trigram GIN indexes declared by Prisma
- Check constraints for money, quantities, formats, ranges, self-reference, active markers, scheduling, consent, and encrypted settings
- Appointment and doctor-schedule exclusion constraints using `btree_gist`
- Audit append-only guard functions and triggers
- Protected-row delete and truncate guards
- Protected MOCK flag and parent-key immutability guards
- MOCK-row insert guard
- Least-privilege `nmh_app_role` and `nmh_maintenance` role setup/grants
- Callback request constraints and protected-row triggers

## Migration coverage

All 12 migration directories were analysed. The final consolidated file uses the current Prisma datamodel as the base structure and applies the migration-only PostgreSQL objects from chronological migration SQL:

1. Initial schema
2. Constraints and audit guard
3. Protected-row delete guard
4. Immutable protected flags
5. Identity mobile and file upload
6. Session family
7. Exchange source session
8. Patient UHID sequence and search indexes
9. Milestone 4 guards
10. Callback request site additions
11. Milestone 6 review fields and constraints
12. Book Test contact fields

The final fields and relationships added in migrations 5 through 12 are represented by the current Prisma datamodel.

## Seed and source findings

No raw SQL tables, views, functions, or triggers outside Prisma and migration SQL were identified in `packages/db/src` or `packages/db/seed`. Seed files create application records only; they are not database structures and are therefore not included in `schema.db`.
