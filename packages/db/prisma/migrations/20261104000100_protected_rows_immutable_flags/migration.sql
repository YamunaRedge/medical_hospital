-- Closes the gaps left by 20261104000000_protected_rows_delete_guard (second M1 review):
--
-- 1. The delete guard trusts the "mock" flag, so the flag itself must be immutable on every
--    guarded table: otherwise `UPDATE ... SET mock = true` (under app privileges, e.g. through an
--    API bug) followed by a maintenance DELETE would erase a real record.
-- 2. Child rows are judged by their parent's flag, so their parent key must be immutable too:
--    otherwise a real BillLine could be re-pointed at a mock Bill and then purged.
-- 3. Order, StoreOrder (clinical/financial, have "mock"), DailyCashClose and WebhookEvent
--    (financial evidence, no "mock": nobody may delete them) were not guarded.
-- 4. protected_table_no_truncate gets a fixed search_path like the row guard.
--
-- These rules hold for every role, the schema owner included. The owner can still DROP or
-- DISABLE a trigger: it is trusted and used only by migrations (see ASSUMPTIONS.md).

CREATE OR REPLACE FUNCTION protected_table_no_truncate() RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  RAISE EXCEPTION '% rows are never hard-deleted (TRUNCATE refused)', TG_TABLE_NAME USING ERRCODE = '42501';
END $$;

-- "mock" is set once, at INSERT (seed or real), and never changes.
CREATE OR REPLACE FUNCTION protected_mock_flag_immutable() RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.mock IS DISTINCT FROM OLD.mock THEN
    RAISE EXCEPTION '%.mock cannot change after insert (it decides what the MOCK purge may delete)', TG_TABLE_NAME
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;

-- A guarded child's parent key never changes (TG_ARGV[0] = the foreign-key column).
CREATE OR REPLACE FUNCTION protected_parent_key_immutable() RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF (to_jsonb(NEW) ->> TG_ARGV[0]) IS DISTINCT FROM (to_jsonb(OLD) ->> TG_ARGV[0]) THEN
    RAISE EXCEPTION '%.% cannot change after insert (the MOCK purge judges this row by its parent)', TG_TABLE_NAME, TG_ARGV[0]
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;

DO $$
DECLARE
  t text;
  i int;
  -- Every guarded table with its own "mock" column (the 18 from the previous migration + 2 new).
  flagged text[] := ARRAY[
    'Patient', 'Consent', 'DataRequest',
    'Appointment', 'Visit', 'ConsultationNote', 'Prescription', 'LabOrder', 'LabResult',
    'Bill', 'Payment', 'PaymentIntent', 'Refund', 'Receipt', 'SchemeClaim', 'PharmacyOrder',
    'StockMovement', 'LabConsumableMovement',
    'Order', 'StoreOrder'
  ];
  -- Newly guarded tables that carry "mock".
  new_flagged text[] := ARRAY['Order', 'StoreOrder'];
  -- Newly guarded tables without "mock": never deletable by anyone (the row guard finds no flag).
  never_deleted text[] := ARRAY['DailyCashClose', 'WebhookEvent'];
  -- Guarded child tables and their parent key: {table, foreign-key column}.
  children text[][] := ARRAY[
    ARRAY['BillLine', 'billId'],
    ARRAY['PrescriptionItem', 'prescriptionId'],
    ARRAY['LabOrderItem', 'labOrderId'],
    ARRAY['LabReport', 'labOrderId'],
    ARRAY['Sample', 'labOrderId'],
    ARRAY['PharmacyOrderItem', 'orderId'],
    ARRAY['FollowUp', 'visitId']
  ];
BEGIN
  FOREACH t IN ARRAY new_flagged LOOP
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                   WHERE table_schema = 'public' AND table_name = t AND column_name = 'mock') THEN
      RAISE EXCEPTION 'protected table % has no mock column', t;
    END IF;
  END LOOP;

  FOREACH t IN ARRAY new_flagged || never_deleted LOOP
    IF to_regclass(format('public.%I', t)) IS NULL THEN
      RAISE EXCEPTION 'protected table % does not exist', t;
    END IF;
    EXECUTE format('CREATE TRIGGER %I BEFORE DELETE ON %I FOR EACH ROW EXECUTE FUNCTION protected_row_delete_guard()',
                   t || '_no_hard_delete', t);
    EXECUTE format('CREATE TRIGGER %I BEFORE TRUNCATE ON %I FOR EACH STATEMENT EXECUTE FUNCTION protected_table_no_truncate()',
                   t || '_no_truncate', t);
  END LOOP;

  FOREACH t IN ARRAY flagged LOOP
    EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OF mock ON %I FOR EACH ROW EXECUTE FUNCTION protected_mock_flag_immutable()',
                   t || '_mock_immutable', t);
  END LOOP;

  FOR i IN 1 .. array_length(children, 1) LOOP
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                   WHERE table_schema = 'public' AND table_name = children[i][1] AND column_name = children[i][2]) THEN
      RAISE EXCEPTION 'protected child %.% does not exist', children[i][1], children[i][2];
    END IF;
    EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OF %I ON %I FOR EACH ROW EXECUTE FUNCTION protected_parent_key_immutable(%L)',
                   children[i][1] || '_parent_immutable', children[i][2], children[i][1], children[i][2]);
  END LOOP;
END $$;
