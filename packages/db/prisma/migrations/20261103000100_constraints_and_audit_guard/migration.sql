-- Constraints Prisma cannot express: CHECKs, exclusion constraints,
-- least-privilege roles and the append-only audit guard.
-- Prisma migrate does not manage CHECK constraints or triggers.
--
-- NULL rule: a CHECK whose result is NULL PASSES in SQL. Every CHECK below is
-- written so it evaluates to TRUE/FALSE, never NULL (IS TRUE, IS NULL, IS NOT NULL).

-- ═══════════════════════════ money ═══════════════════════════
-- Every *Paise column is non-negative (variancePaise is a signed difference).
DO $$
DECLARE c record;
BEGIN
  FOR c IN
    SELECT table_name, column_name FROM information_schema.columns
    WHERE table_schema = 'public' AND column_name LIKE '%Paise' AND column_name <> 'variancePaise'
  LOOP
    EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I CHECK (%I >= 0)',
      c.table_name, c.table_name || '_' || c.column_name || '_nonneg', c.column_name);
  END LOOP;
END $$;

ALTER TABLE "Service"        ADD CONSTRAINT "Service_price_range_chk"       CHECK ("priceMinPaise" IS NULL OR "priceMaxPaise" IS NULL OR "priceMinPaise" <= "priceMaxPaise");
ALTER TABLE "Package"        ADD CONSTRAINT "Package_mrp_ge_price_chk"      CHECK ("mrpPaise" IS NULL OR "mrpPaise" >= "pricePaise");
ALTER TABLE "Bill"           ADD CONSTRAINT "Bill_discount_le_total_chk"    CHECK ("discountPaise" <= "totalPaise");
ALTER TABLE "Bill"           ADD CONSTRAINT "Bill_paid_le_due_chk"          CHECK ("paidPaise" <= "totalPaise" - "discountPaise");
ALTER TABLE "Bill"           ADD CONSTRAINT "Bill_refund_le_paid_chk"       CHECK ("refundedPaise" <= "paidPaise");
ALTER TABLE "BillLine"       ADD CONSTRAINT "BillLine_amount_chk"           CHECK ("amountPaise"::bigint = "qty"::bigint * "unitPricePaise" + "gstPaise");
ALTER TABLE "Refund"         ADD CONSTRAINT "Refund_amount_pos_chk"         CHECK ("amountPaise" > 0);
ALTER TABLE "Payment"        ADD CONSTRAINT "Payment_amount_pos_chk"        CHECK ("amountPaise" > 0);
ALTER TABLE "PaymentIntent"  ADD CONSTRAINT "PaymentIntent_amount_pos_chk"  CHECK ("amountPaise" > 0);
ALTER TABLE "PaymentIntent"  ADD CONSTRAINT "PaymentIntent_inr_chk"         CHECK ("currency" = 'INR');
ALTER TABLE "PaymentIntent"  ADD CONSTRAINT "PaymentIntent_target_chk"      CHECK (num_nonnulls("billId", "storeOrderId") >= 1);
ALTER TABLE "SchemeClaim"    ADD CONSTRAINT "SchemeClaim_approved_le_claimed_chk" CHECK ("amountApprovedPaise" IS NULL OR "amountApprovedPaise" <= "amountClaimedPaise");
ALTER TABLE "SchemeClaim"    ADD CONSTRAINT "SchemeClaim_payer_chk"         CHECK (num_nonnulls("schemeId", "insurerId") = 1);
ALTER TABLE "DailyCashClose" ADD CONSTRAINT "DailyCashClose_variance_chk"   CHECK ("variancePaise" = "countedPaise" - "expectedPaise");
ALTER TABLE "Medicine"       ADD CONSTRAINT "Medicine_gst_rate_chk"         CHECK ("gstRateBp" BETWEEN 0 AND 10000);
ALTER TABLE "DailyRollup"    ADD CONSTRAINT "DailyRollup_one_value_chk"     CHECK (num_nonnulls("value", "valuePaise") = 1);

-- ═══════════════════════════ stock and quantities ═══════════════════════════
ALTER TABLE "StockBatch"        ADD CONSTRAINT "StockBatch_qty_nonneg"      CHECK ("qty" >= 0);
ALTER TABLE "LabConsumable"     ADD CONSTRAINT "LabConsumable_qty_nonneg"   CHECK ("qty" >= 0);
ALTER TABLE "BloodStock"        ADD CONSTRAINT "BloodStock_units_nonneg"    CHECK ("units" >= 0);
ALTER TABLE "PharmacyOrderItem" ADD CONSTRAINT "PharmacyOrderItem_qty_pos"  CHECK ("qty" > 0);
ALTER TABLE "CartItem"          ADD CONSTRAINT "CartItem_qty_pos"           CHECK ("qty" > 0);
ALTER TABLE "BillLine"          ADD CONSTRAINT "BillLine_qty_pos"           CHECK ("qty" > 0);
ALTER TABLE "PrescriptionItem"  ADD CONSTRAINT "PrescriptionItem_qty_pos"   CHECK ("quantity" > 0 AND "durationDays" > 0);
ALTER TABLE "BloodRequest"      ADD CONSTRAINT "BloodRequest_units_pos"     CHECK ("unitsNeeded" > 0);
ALTER TABLE "Intake"            ADD CONSTRAINT "Intake_seats_nonneg"        CHECK ("seats" >= 0);
ALTER TABLE "FileObject"        ADD CONSTRAINT "FileObject_size_pos"        CHECK ("sizeBytes" > 0);
ALTER TABLE "LabTest"           ADD CONSTRAINT "LabTest_tat_pos"            CHECK ("turnaroundHours" > 0);
ALTER TABLE "Doctor"            ADD CONSTRAINT "Doctor_experience_nonneg"   CHECK ("experienceYears" >= 0);
ALTER TABLE "User"              ADD CONSTRAINT "User_failed_logins_nonneg"  CHECK ("failedLoginCount" >= 0);
ALTER TABLE "PatientOtp"        ADD CONSTRAINT "PatientOtp_attempts_nonneg" CHECK ("attempts" BETWEEN 0 AND 10);
ALTER TABLE "PatientOtp"        ADD CONSTRAINT "PatientOtp_mobile_fmt"      CHECK ("mobile" ~ '^[6-9][0-9]{9}$');
ALTER TABLE "StockMovement"     ADD CONSTRAINT "StockMovement_delta_nonzero" CHECK ("qtyDelta" <> 0);
ALTER TABLE "LabConsumableMovement" ADD CONSTRAINT "LabConsumableMovement_delta_nonzero" CHECK ("delta" <> 0);
ALTER TABLE "Camp"              ADD CONSTRAINT "Camp_capacity_pos"          CHECK ("capacity" IS NULL OR "capacity" > 0);
ALTER TABLE "Event"             ADD CONSTRAINT "Event_capacity_pos"         CHECK ("capacity" IS NULL OR "capacity" > 0);

-- ═══════════════════════════ exactly-one / either-or ═══════════════════════════
ALTER TABLE "CartItem"         ADD CONSTRAINT "CartItem_one_target_chk"     CHECK (num_nonnulls("labTestId", "packageId", "medicineId") = 1);
ALTER TABLE "LabOrderItem"     ADD CONSTRAINT "LabOrderItem_one_target_chk" CHECK (num_nonnulls("labTestId", "packageId") = 1);
ALTER TABLE "PrescriptionItem" ADD CONSTRAINT "PrescriptionItem_what_chk"   CHECK ("medicineId" IS NOT NULL OR "freeText" IS NOT NULL);
ALTER TABLE "PackageItem"      ADD CONSTRAINT "PackageItem_what_chk"        CHECK ("labTestId" IS NOT NULL OR ("labelTe" IS NOT NULL AND "labelEn" IS NOT NULL));
ALTER TABLE "Prescription"     ADD CONSTRAINT "Prescription_prescriber_chk" CHECK ("visitId" IS NULL OR "doctorId" IS NOT NULL);
ALTER TABLE "Faq"              ADD CONSTRAINT "Faq_scope_target_chk"        CHECK (
  ("scope" = 'department' AND "departmentId" IS NOT NULL AND "doctorId" IS NULL AND "serviceId" IS NULL) OR
  ("scope" = 'doctor'     AND "doctorId"     IS NOT NULL AND "departmentId" IS NULL AND "serviceId" IS NULL) OR
  ("scope" = 'service'    AND "serviceId"    IS NOT NULL AND "departmentId" IS NULL AND "doctorId" IS NULL) OR
  ("scope" IN ('general', 'college') AND num_nonnulls("departmentId", "doctorId", "serviceId") = 0)
);
ALTER TABLE "NotificationPreference" ADD CONSTRAINT "NotificationPreference_owner_chk" CHECK (num_nonnulls("patientId", "userId") = 1);
ALTER TABLE "LabReport"        ADD CONSTRAINT "LabReport_release_pair_chk"  CHECK (("releasedAt" IS NULL) = ("releasedById" IS NULL));
ALTER TABLE "LabReport"        ADD CONSTRAINT "LabReport_verify_pair_chk"   CHECK (("verifiedAt" IS NULL) = ("verifiedById" IS NULL));
ALTER TABLE "LabReport"        ADD CONSTRAINT "LabReport_release_after_verify_chk" CHECK ("releasedAt" IS NULL OR "verifiedAt" IS NOT NULL);
ALTER TABLE "LabResult"        ADD CONSTRAINT "LabResult_verify_pair_chk"   CHECK (("verifiedAt" IS NULL) = ("verifiedById" IS NULL));
-- Indian mobile numbers are stored normalised (10 digits, 6-9 first) so uniques like (campId, mobile) hold.
DO $$
DECLARE c record;
BEGIN
  FOR c IN SELECT * FROM (VALUES
    ('Alumni', 'mobile'), ('Patient', 'altMobile'), ('CampRegistration', 'mobile'), ('EventRegistration', 'mobile'),
    ('JobApplication', 'mobile'), ('Enquiry', 'mobile'), ('Application', 'mobile'), ('DonorRegistration', 'mobile'),
    ('BloodRequest', 'contactMobile'), ('Referrer', 'mobile'), ('Referral', 'patientMobile'), ('Driver', 'mobile'),
    ('Feedback', 'contactMobile')
  ) AS t(tbl, col)
  LOOP
    EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I CHECK (%I IS NULL OR %I ~ %L)',
      c.tbl, c.tbl || '_' || c.col || '_fmt', c.col, c.col, '^[6-9][0-9]{9}$');
  END LOOP;
END $$;
-- An ambulance caller may ring from a landline: digits only, 10 to 15 long.
ALTER TABLE "AmbulanceRequest" ADD CONSTRAINT "AmbulanceRequest_callerMobile_fmt" CHECK ("callerMobile" ~ '^[0-9]{10,15}$');
ALTER TABLE "Banner"           ADD CONSTRAINT "Banner_range_chk"  CHECK ("startsAt" IS NULL OR "endsAt" IS NULL OR "startsAt" < "endsAt");
ALTER TABLE "Message"          ADD CONSTRAINT "Message_attempts_nonneg"     CHECK ("attempts" >= 0);
ALTER TABLE "OutboxEvent"      ADD CONSTRAINT "OutboxEvent_attempts_nonneg" CHECK ("attempts" >= 0);
ALTER TABLE "Setting"          ADD CONSTRAINT "Setting_encrypted_keyid_chk" CHECK (NOT "encrypted" OR "keyId" IS NOT NULL);

-- ═══════════════════════════ self references ═══════════════════════════
ALTER TABLE "FamilyLink"   ADD CONSTRAINT "FamilyLink_not_self_chk"   CHECK ("ownerPatientId" <> "memberPatientId");
ALTER TABLE "Substitution" ADD CONSTRAINT "Substitution_not_self_chk" CHECK ("medicineId" <> "substituteMedicineId");
ALTER TABLE "Patient"      ADD CONSTRAINT "Patient_not_merged_self_chk" CHECK ("mergedIntoId" IS NULL OR "mergedIntoId" <> "id");

-- ═══════════════════════════ "active" marker columns (TRUE or NULL) ═══════════════════════════
-- Unique(..., marker) treats NULLs as distinct, so only one TRUE row can exist per key.
ALTER TABLE "DoctorDepartment"     ADD CONSTRAINT "DoctorDepartment_primary_marker_chk" CHECK ("isPrimary" IS NULL OR "isPrimary" IS TRUE);
ALTER TABLE "NotificationTemplate" ADD CONSTRAINT "NotificationTemplate_active_marker_chk" CHECK ("active" IS NULL OR "active" IS TRUE);
ALTER TABLE "Consent"              ADD CONSTRAINT "Consent_active_marker_chk" CHECK (
  ("active" IS NULL AND "withdrawnAt" IS NOT NULL) OR ("active" IS TRUE AND "withdrawnAt" IS NULL)
);
ALTER TABLE "Cart"                 ADD CONSTRAINT "Cart_active_marker_chk"    CHECK (
  ("status" = 'active' AND "isActive" IS TRUE) OR ("status" <> 'active' AND "isActive" IS NULL)
);
ALTER TABLE "Cart"                 ADD CONSTRAINT "Cart_owner_chk"            CHECK (num_nonnulls("userId", "sessionKey") >= 1);

-- ═══════════════════════════ scheduling ═══════════════════════════
ALTER TABLE "DoctorSchedule" ADD CONSTRAINT "DoctorSchedule_weekday_chk"  CHECK ("weekday" BETWEEN 0 AND 6);
ALTER TABLE "DoctorSchedule" ADD CONSTRAINT "DoctorSchedule_minutes_chk"  CHECK ("startMinute" >= 0 AND "endMinute" <= 1440 AND "startMinute" < "endMinute");
ALTER TABLE "DoctorSchedule" ADD CONSTRAINT "DoctorSchedule_slots_chk"    CHECK ("slotMinutes" > 0 AND "maxTokens" > 0);
ALTER TABLE "DoctorSchedule" ADD CONSTRAINT "DoctorSchedule_validity_chk" CHECK ("validFrom" IS NULL OR "validTo" IS NULL OR "validFrom" <= "validTo");
ALTER TABLE "DoctorLeave"    ADD CONSTRAINT "DoctorLeave_range_chk"       CHECK ("startsAt" < "endsAt");
ALTER TABLE "Camp"           ADD CONSTRAINT "Camp_range_chk"              CHECK ("startsAt" < "endsAt");
ALTER TABLE "Event"          ADD CONSTRAINT "Event_range_chk"             CHECK ("startsAt" < "endsAt");
ALTER TABLE "Appointment"    ADD CONSTRAINT "Appointment_slot_range_chk"  CHECK ("slotStart" < "slotEnd");
-- activeSlot is TRUE while the booking holds the slot and NULL once cancelled.
ALTER TABLE "Appointment"    ADD CONSTRAINT "Appointment_active_slot_chk" CHECK (
  ("status" = 'cancelled' AND "activeSlot" IS NULL AND "cancelledAt" IS NOT NULL) OR
  ("status" <> 'cancelled' AND "activeSlot" IS TRUE AND "cancelledAt" IS NULL)
);
ALTER TABLE "QueueToken"     ADD CONSTRAINT "QueueToken_number_pos"       CHECK ("number" > 0);
ALTER TABLE "NotificationPreference" ADD CONSTRAINT "NotificationPreference_quiet_chk" CHECK (
  ("quietStart" IS NULL OR "quietStart" BETWEEN 0 AND 1439) AND ("quietEnd" IS NULL OR "quietEnd" BETWEEN 0 AND 1439)
);

-- No overlapping active bookings for a doctor, even with different slot lengths.
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_no_overlap_excl"
  EXCLUDE USING gist ("doctorId" WITH =, tsrange("slotStart", "slotEnd", '[)') WITH &&)
  WHERE ("activeSlot" IS TRUE AND "doctorId" IS NOT NULL);

-- No overlapping OPD sessions for a doctor on the same weekday.
ALTER TABLE "DoctorSchedule" ADD CONSTRAINT "DoctorSchedule_no_overlap_excl"
  EXCLUDE USING gist ("doctorId" WITH =, "weekday" WITH =, int4range("startMinute", "endMinute", '[)') WITH &&,
                      daterange(COALESCE("validFrom", '-infinity'::date), COALESCE("validTo", 'infinity'::date), '[]') WITH &&);

-- ═══════════════════════════ people and formats ═══════════════════════════
-- Mobile may be NULL only after DPDP erasure (pseudonymisation).
ALTER TABLE "Patient" ADD CONSTRAINT "Patient_mobile_fmt"       CHECK (
  ("mobile" IS NULL AND "erasedAt" IS NOT NULL) OR ("mobile" IS NOT NULL AND "mobile" ~ '^[6-9][0-9]{9}$')
);
ALTER TABLE "Patient" ADD CONSTRAINT "Patient_aadhaar4_fmt"     CHECK ("aadhaarLast4" IS NULL OR "aadhaarLast4" ~ '^[0-9]{4}$');
ALTER TABLE "Patient" ADD CONSTRAINT "Patient_aadhaar_consent_chk" CHECK ("aadhaarLast4" IS NULL OR "aadhaarConsentAt" IS NOT NULL);
ALTER TABLE "Patient" ADD CONSTRAINT "Patient_age_chk"          CHECK ("ageYears" IS NULL OR "ageYears" BETWEEN 0 AND 130);
ALTER TABLE "Patient" ADD CONSTRAINT "Patient_pincode_fmt"      CHECK ("pincode" IS NULL OR "pincode" ~ '^[0-9]{6}$');
ALTER TABLE "Patient" ADD CONSTRAINT "Patient_uhid_fmt"         CHECK ("uhid" ~ '^NMH-[0-9]{4}-[0-9]{6}$');
ALTER TABLE "PharmacyOrder" ADD CONSTRAINT "PharmacyOrder_pickup_fmt" CHECK ("pickupCode" IS NULL OR "pickupCode" ~ '^[A-Z0-9]{6}$');
ALTER TABLE "Feedback"   ADD CONSTRAINT "Feedback_rating_chk"   CHECK ("rating" BETWEEN 1 AND 5);
ALTER TABLE "MediaAsset" ADD CONSTRAINT "MediaAsset_focal_chk"  CHECK ("focalX" BETWEEN 0 AND 1 AND "focalY" BETWEEN 0 AND 1 AND "width" > 0 AND "height" > 0);
ALTER TABLE "AmbulanceRequest" ADD CONSTRAINT "AmbulanceRequest_latlng_chk" CHECK (
  ("lat" IS NULL) = ("lng" IS NULL) AND ("lat" IS NULL OR ("lat" BETWEEN -90 AND 90 AND "lng" BETWEEN -180 AND 180))
);
-- A testimonial can only be published with the patient's consent.
ALTER TABLE "Testimonial" ADD CONSTRAINT "Testimonial_consent_chk" CHECK ("status" <> 'published' OR ("consentGiven" AND "consentRef" IS NOT NULL));

-- ═══════════════════════════ te/en pairs ═══════════════════════════
-- Optional Telugu/English pairs are both set or both empty.
DO $$
DECLARE c record;
BEGIN
  FOR c IN
    SELECT te.table_name, te.column_name AS te_col, en.column_name AS en_col
    FROM information_schema.columns te
    JOIN information_schema.columns en
      ON en.table_schema = te.table_schema AND en.table_name = te.table_name
     AND en.column_name = left(te.column_name, length(te.column_name) - 2) || 'En'
    WHERE te.table_schema = 'public' AND te.column_name ~ '[a-z]Te$'
      AND (te.is_nullable = 'YES' OR en.is_nullable = 'YES')
  LOOP
    EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I CHECK ((%I IS NULL) = (%I IS NULL))',
      c.table_name, left(c.table_name || '_' || c.te_col || '_pair', 63), c.te_col, c.en_col);
  END LOOP;
END $$;

-- ═══════════════════════════ least-privilege roles ═══════════════════════════
-- Group roles. Login roles (nmh_app for the API, nmh_jobs for workers/purge)
-- are created by docker/postgres/init or by the DBA in production.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'nmh_app_role') THEN
    CREATE ROLE nmh_app_role NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'nmh_maintenance') THEN
    CREATE ROLE nmh_maintenance NOLOGIN;
  END IF;
END $$;

GRANT USAGE ON SCHEMA public TO nmh_app_role, nmh_maintenance;
-- The application may read and write data, but never DDL, and never alter the audit log.
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO nmh_app_role;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO nmh_app_role;
REVOKE UPDATE, DELETE, TRUNCATE ON "AuditLog" FROM nmh_app_role;
-- Ledgers are append-only for the application (corrections are new rows).
REVOKE UPDATE, DELETE, TRUNCATE ON "StockMovement", "LabConsumableMovement" FROM nmh_app_role;
-- Receipts and webhook events are never deleted; only their processing columns may change.
REVOKE UPDATE, DELETE, TRUNCATE ON "Receipt", "WebhookEvent" FROM nmh_app_role;
GRANT UPDATE ("fileId") ON "Receipt" TO nmh_app_role;
GRANT UPDATE ("processedAt", "error") ON "WebhookEvent" TO nmh_app_role;
-- Payments and refunds change status, but are never deleted.
REVOKE DELETE, TRUNCATE ON "Payment", "Refund", "BillLine", "Bill", "PaymentIntent", "Consent", "DataRequest" FROM nmh_app_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO nmh_app_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO nmh_app_role;
-- Maintenance (MOCK purge, DPDP erasure, retention) reads, pseudonymises and deletes.
GRANT SELECT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO nmh_maintenance;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, UPDATE, DELETE ON TABLES TO nmh_maintenance;
-- Prisma's bookkeeping table exists under `migrate deploy` but not during shadow-database
-- replay (`migrate diff --from-migrations`, `migrate dev`), so guard the REVOKE.
DO $$
BEGIN
  IF to_regclass('public."_prisma_migrations"') IS NOT NULL THEN
    REVOKE ALL ON "_prisma_migrations" FROM nmh_app_role, nmh_maintenance;
  END IF;
END $$;

-- ═══════════════════════════ append-only audit log ═══════════════════════════
-- Nobody may UPDATE, DELETE or TRUNCATE audit rows, the table owner included,
-- except the nmh_maintenance role, which may only:
--   (a) delete rows flagged mock (MOCK purge), and
--   (b) pseudonymise: set before/after/ip/userAgent to NULL (DPDP erasure), with nothing else changing.
CREATE OR REPLACE FUNCTION audit_log_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF current_user = 'nmh_maintenance' THEN
    IF TG_OP = 'DELETE' AND OLD.mock THEN
      RETURN OLD;
    END IF;
    IF TG_OP = 'UPDATE'
       AND (NEW.id, NEW."actorUserId", NEW."actorRole", NEW.action, NEW.entity, NEW."entityId", NEW."requestId", NEW.mock, NEW."createdAt")
           IS NOT DISTINCT FROM
           (OLD.id, OLD."actorUserId", OLD."actorRole", OLD.action, OLD.entity, OLD."entityId", OLD."requestId", OLD.mock, OLD."createdAt")
       AND (NEW.before      IS NULL OR NEW.before      IS NOT DISTINCT FROM OLD.before)
       AND (NEW.after       IS NULL OR NEW.after       IS NOT DISTINCT FROM OLD.after)
       AND (NEW.ip          IS NULL OR NEW.ip          IS NOT DISTINCT FROM OLD.ip)
       AND (NEW."userAgent" IS NULL OR NEW."userAgent" IS NOT DISTINCT FROM OLD."userAgent") THEN
      RETURN NEW;
    END IF;
  END IF;
  RAISE EXCEPTION 'AuditLog is append-only (% refused)', TG_OP USING ERRCODE = '42501';
END $$;

CREATE TRIGGER audit_log_no_update_delete
  BEFORE UPDATE OR DELETE ON "AuditLog"
  FOR EACH ROW EXECUTE FUNCTION audit_log_guard();

CREATE OR REPLACE FUNCTION audit_log_no_truncate() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'AuditLog is append-only (TRUNCATE refused)' USING ERRCODE = '42501';
END $$;

CREATE TRIGGER audit_log_no_truncate
  BEFORE TRUNCATE ON "AuditLog"
  FOR EACH STATEMENT EXECUTE FUNCTION audit_log_no_truncate();
