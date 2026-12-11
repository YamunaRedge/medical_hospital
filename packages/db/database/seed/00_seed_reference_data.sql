\set ON_ERROR_STOP on
\encoding UTF8
\echo '  [SQL] Reference and access-control data preserved'
\echo '  Status: SKIPPED (roles and permissions are not modified by the catalog seed)'
INSERT INTO nmh_seed_summary(category, inserted, updated, skipped)
VALUES ('Reference Data',0,0,0);
