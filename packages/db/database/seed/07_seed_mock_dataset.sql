\set ON_ERROR_STOP on
\encoding UTF8
\echo '  [SQL] Complete patient and appointment mock dataset'
BEGIN;
INSERT INTO "Patient" ("id","uhid","name","nameTe","dob","ageYears","gender","mobile","addressLine","villageTown","district","pincode","preferredLocale","mock","createdAt","updatedAt")
SELECT 'seed_patient_'||lpad(g::text,3,'0'),
       'NMH-'||(2026+(g%2))::text||'-'||lpad(g::text,6,'0'),'Sample Patient '||g,'నమూనా రోగి '||g,
       DATE '1980-01-01'+(g%15000),(18+(g%65)),(CASE g%3 WHEN 0 THEN 'female' WHEN 1 THEN 'male' ELSE 'other' END)::"Gender",'900000'||lpad(g::text,4,'0'),
       'Sample address '||g,CASE g%7 WHEN 0 THEN 'Nellore' WHEN 1 THEN 'Kavali' WHEN 2 THEN 'Gudur' WHEN 3 THEN 'Sullurpeta' WHEN 4 THEN 'Naidupeta' WHEN 5 THEN 'Atmakur' ELSE 'Venkatagiri' END,
       'Nellore','524001','te',true,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP
FROM generate_series(1,200) g
ON CONFLICT ("uhid") DO UPDATE SET "name"=EXCLUDED."name","nameTe"=EXCLUDED."nameTe","updatedAt"=CURRENT_TIMESTAMP
WHERE "Patient"."mock" IS TRUE;

INSERT INTO "Appointment" ("id","referenceCode","patientId","departmentId","doctorId","slotStart","slotEnd","activeSlot","source","status","reason","cancelledAt","cancelReason","mock","createdAt","updatedAt")
SELECT 'seed_appointment_'||lpad(g::text,3,'0'),
       'NMH-MOCK-A'||lpad(g::text,6,'0'),
       p.id,dd."departmentId",d.id,
       slot.starts_at,slot.starts_at+INTERVAL '15 minutes',
       CASE WHEN g%7=0 THEN NULL ELSE true END,
       (ARRAY['web','whatsapp','call','walkin','reception'])[(g%5)+1]::"BookingSource",
       (CASE WHEN g%7=0 THEN 'cancelled' ELSE 'booked' END)::"AppointmentStatus",
       'Nellore demo appointment',
       CASE WHEN g%7=0 THEN slot.starts_at-INTERVAL '1 day' ELSE NULL END,
       CASE WHEN g%7=0 THEN 'patient request (demo)' ELSE NULL END,
       true,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP
FROM generate_series(1,500) g
JOIN "Patient" p ON p.id='seed_patient_'||lpad(((g-1)%200+1)::text,3,'0') AND p.mock
JOIN "Doctor" d ON d.id='seed_doctor_'||lpad(((g-1)%60+1)::text,3,'0') AND d.mock
JOIN "DoctorDepartment" dd ON dd."doctorId"=d.id AND dd."isPrimary" IS TRUE
CROSS JOIN LATERAL (
  SELECT
    (CURRENT_DATE+1+((g-1)%30)+CASE WHEN EXTRACT(DOW FROM CURRENT_DATE+1+((g-1)%30))=0 THEN 1 ELSE 0 END)::date AS appointment_date,
    floor((g-1)/60)::int AS slot_number
) day
CROSS JOIN LATERAL (
  SELECT day.appointment_date::timestamp+INTERVAL '9 hours'+INTERVAL '15 minutes'*day.slot_number AS starts_at
) slot
ON CONFLICT ("referenceCode") DO UPDATE SET
  "departmentId"=EXCLUDED."departmentId","doctorId"=EXCLUDED."doctorId",
  "slotStart"=EXCLUDED."slotStart","slotEnd"=EXCLUDED."slotEnd",
  "activeSlot"=EXCLUDED."activeSlot","status"=EXCLUDED."status",
  "cancelledAt"=EXCLUDED."cancelledAt","cancelReason"=EXCLUDED."cancelReason",
  "updatedAt"=CURRENT_TIMESTAMP
WHERE "Appointment"."mock" IS TRUE;

INSERT INTO nmh_seed_summary(category, inserted, updated, skipped)
SELECT 'Patients and Appointments',(SELECT count(*) FROM "Patient" WHERE mock)+(SELECT count(*) FROM "Appointment" WHERE mock),0,0;
COMMIT;
\echo '  Status: SUCCESS'
