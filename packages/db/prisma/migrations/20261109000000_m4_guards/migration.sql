-- Milestone 4 guards (carried forward in KNOWN_ISSUES.md from M1-M3):
--
-- 1. Front-desk and admissions records join the hard-delete guard (same function, same rules:
--    only nmh_maintenance may delete them, and only MOCK rows): referrals, ambulance and blood
--    requests, scheme cards, testimonials, feedback, complaints, enquiries, applications, donors.
--    Their mock flag becomes immutable like the others.
-- 2. MOCK rows are created only by the seed (schema owner). The app and jobs logins can never
--    insert a row with mock = true, so an API bug cannot plant a row the purge would later
--    delete. Exception: the integration-test database (name ending in _test), whose fixtures
--    are created through the app login; a test proves the guard by setting nmh.enforce_mock_guard.
-- 3. Evidence links that could silently lose their target become RESTRICT: a pharmacy order's
--    prescription upload, a receipt's payment, and the store order behind a bill, lab order or
--    pharmacy order.

DO $$
DECLARE
  t text;
  guarded text[] := ARRAY[
    'Referral', 'AmbulanceRequest', 'BloodRequest', 'PatientSchemeCard', 'Testimonial',
    'Feedback', 'Complaint', 'Enquiry', 'Application', 'DonorRegistration'
  ];
BEGIN
  FOREACH t IN ARRAY guarded LOOP
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                   WHERE table_schema = 'public' AND table_name = t AND column_name = 'mock') THEN
      RAISE EXCEPTION 'protected table % has no mock column', t;
    END IF;
    EXECUTE format('CREATE TRIGGER %I BEFORE DELETE ON %I FOR EACH ROW EXECUTE FUNCTION protected_row_delete_guard()', t || '_no_hard_delete', t);
    EXECUTE format('CREATE TRIGGER %I BEFORE TRUNCATE ON %I FOR EACH STATEMENT EXECUTE FUNCTION protected_table_no_truncate()', t || '_no_truncate', t);
    EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OF mock ON %I FOR EACH ROW EXECUTE FUNCTION protected_mock_flag_immutable()', t || '_mock_immutable', t);
  END LOOP;
END $$;

CREATE OR REPLACE FUNCTION mock_insert_guard() RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.mock IS TRUE
     AND current_user IN ('nmh_app', 'nmh_jobs')
     AND (right(current_database(), 5) <> '_test' OR current_setting('nmh.enforce_mock_guard', true) = 'on') THEN
    RAISE EXCEPTION '%: MOCK rows are created only by the seed (refused for %)', TG_TABLE_NAME, current_user USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;

DO $$
DECLARE
  t text;
BEGIN
  FOR t IN SELECT c.table_name FROM information_schema.columns c
           JOIN information_schema.tables x ON x.table_schema = c.table_schema AND x.table_name = c.table_name AND x.table_type = 'BASE TABLE'
           WHERE c.table_schema = 'public' AND c.column_name = 'mock' AND c.data_type = 'boolean'
  LOOP
    EXECUTE format('CREATE TRIGGER %I BEFORE INSERT ON %I FOR EACH ROW EXECUTE FUNCTION mock_insert_guard()', t || '_mock_insert_guard', t);
  END LOOP;
END $$;

ALTER TABLE "PharmacyOrder" DROP CONSTRAINT "PharmacyOrder_rxFileId_fkey",
  ADD CONSTRAINT "PharmacyOrder_rxFileId_fkey" FOREIGN KEY ("rxFileId") REFERENCES "FileObject"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PharmacyOrder" DROP CONSTRAINT "PharmacyOrder_storeOrderId_fkey",
  ADD CONSTRAINT "PharmacyOrder_storeOrderId_fkey" FOREIGN KEY ("storeOrderId") REFERENCES "StoreOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "LabOrder" DROP CONSTRAINT "LabOrder_storeOrderId_fkey",
  ADD CONSTRAINT "LabOrder_storeOrderId_fkey" FOREIGN KEY ("storeOrderId") REFERENCES "StoreOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Bill" DROP CONSTRAINT "Bill_storeOrderId_fkey",
  ADD CONSTRAINT "Bill_storeOrderId_fkey" FOREIGN KEY ("storeOrderId") REFERENCES "StoreOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Receipt" DROP CONSTRAINT "Receipt_paymentId_fkey",
  ADD CONSTRAINT "Receipt_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
