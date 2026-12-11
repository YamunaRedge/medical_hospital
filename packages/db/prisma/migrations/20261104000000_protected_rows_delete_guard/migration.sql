-- Clinical, financial and consent rows are never hard-deleted (PLAN §3). Corrections are new
-- rows or status changes; DPDP erasure pseudonymises (Patient.erasedAt) instead of deleting.
--
-- Privileges alone are not enough: nmh_maintenance holds DELETE on every table (for the MOCK
-- purge and retention jobs), and the schema owner can delete anything. So a row-level trigger
-- refuses every DELETE on these tables, for every role, with one exception:
--   nmh_maintenance may delete a row that is MOCK, either through its own "mock" column, or,
--   for child tables without one, through its parent's "mock" column (TG_ARGV: parent, fk).
-- A statement-level trigger refuses TRUNCATE (which skips row triggers) for everyone.

CREATE OR REPLACE FUNCTION protected_row_delete_guard() RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  is_mock boolean;
BEGIN
  IF current_user = 'nmh_maintenance' THEN
    IF TG_NARGS = 0 THEN
      is_mock := (to_jsonb(OLD) ->> 'mock')::boolean;
    ELSE
      EXECUTE format('SELECT mock FROM %I WHERE id = $1', TG_ARGV[0])
        INTO is_mock
        USING to_jsonb(OLD) ->> TG_ARGV[1];
    END IF;
    IF is_mock IS TRUE THEN
      RETURN OLD;
    END IF;
  END IF;
  RAISE EXCEPTION '% rows are never hard-deleted (DELETE refused for %); only MOCK rows may be purged, by nmh_maintenance',
    TG_TABLE_NAME, current_user USING ERRCODE = '42501';
END $$;

CREATE OR REPLACE FUNCTION protected_table_no_truncate() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% rows are never hard-deleted (TRUNCATE refused)', TG_TABLE_NAME USING ERRCODE = '42501';
END $$;

DO $$
DECLARE
  t text;
  -- Tables that carry their own "mock" column.
  direct text[] := ARRAY[
    'Patient', 'Consent', 'DataRequest',
    'Appointment', 'Visit', 'ConsultationNote', 'Prescription', 'LabOrder', 'LabResult',
    'Bill', 'Payment', 'PaymentIntent', 'Refund', 'Receipt', 'SchemeClaim', 'PharmacyOrder',
    'StockMovement', 'LabConsumableMovement'
  ];
  -- Child tables without a "mock" column: {table, parent table, foreign-key column}.
  children text[][] := ARRAY[
    ARRAY['BillLine', 'Bill', 'billId'],
    ARRAY['PrescriptionItem', 'Prescription', 'prescriptionId'],
    ARRAY['LabOrderItem', 'LabOrder', 'labOrderId'],
    ARRAY['LabReport', 'LabOrder', 'labOrderId'],
    ARRAY['Sample', 'LabOrder', 'labOrderId'],
    ARRAY['PharmacyOrderItem', 'PharmacyOrder', 'orderId'],
    ARRAY['FollowUp', 'Visit', 'visitId']
  ];
  i int;
BEGIN
  FOREACH t IN ARRAY direct LOOP
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                   WHERE table_schema = 'public' AND table_name = t AND column_name = 'mock') THEN
      RAISE EXCEPTION 'protected table % has no mock column', t;
    END IF;
    EXECUTE format('CREATE TRIGGER %I BEFORE DELETE ON %I FOR EACH ROW EXECUTE FUNCTION protected_row_delete_guard()',
                   t || '_no_hard_delete', t);
    EXECUTE format('CREATE TRIGGER %I BEFORE TRUNCATE ON %I FOR EACH STATEMENT EXECUTE FUNCTION protected_table_no_truncate()',
                   t || '_no_truncate', t);
  END LOOP;

  FOR i IN 1 .. array_length(children, 1) LOOP
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                   WHERE table_schema = 'public' AND table_name = children[i][1] AND column_name = children[i][3])
       OR NOT EXISTS (SELECT 1 FROM information_schema.columns
                      WHERE table_schema = 'public' AND table_name = children[i][2] AND column_name = 'mock') THEN
      RAISE EXCEPTION 'protected child % -> %.% is not valid', children[i][1], children[i][2], children[i][3];
    END IF;
    EXECUTE format('CREATE TRIGGER %I BEFORE DELETE ON %I FOR EACH ROW EXECUTE FUNCTION protected_row_delete_guard(%L, %L)',
                   children[i][1] || '_no_hard_delete', children[i][1], children[i][2], children[i][3]);
    EXECUTE format('CREATE TRIGGER %I BEFORE TRUNCATE ON %I FOR EACH STATEMENT EXECUTE FUNCTION protected_table_no_truncate()',
                   children[i][1] || '_no_truncate', children[i][1]);
  END LOOP;
END $$;
