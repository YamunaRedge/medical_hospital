\set ON_ERROR_STOP on
\encoding UTF8
\echo '  [SQL] User accounts and role assignments preserved'
\echo '  Status: SKIPPED (the catalog seed does not create accounts or change credentials/RBAC)'
INSERT INTO nmh_seed_summary(category, inserted, updated, skipped)
VALUES ('Staff and Demo Users',0,0,0);
