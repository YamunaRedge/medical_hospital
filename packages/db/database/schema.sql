-- =====================================================
-- NARAYANA HOSPITAL & MEDICAL COLLEGE
-- COMPLETE CONSOLIDATED POSTGRESQL DATABASE SCHEMA
-- Generated from Prisma schema plus migration-only PostgreSQL objects
-- =====================================================

-- 01. DATABASE SCHEMAS, EXTENSIONS, ENUMS, TABLES AND INDEXES

-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateExtension
CREATE EXTENSION IF NOT EXISTS "btree_gist";

-- CreateExtension
CREATE EXTENSION IF NOT EXISTS "pg_trgm";

-- CreateEnum
CREATE TYPE "Portal" AS ENUM ('web_hospital', 'web_college', 'portal_patient', 'portal_reception', 'portal_doctor', 'portal_lab', 'portal_pharmacy', 'portal_billing', 'portal_referrer', 'portal_admin');

-- CreateEnum
CREATE TYPE "EmploymentType" AS ENUM ('full_time', 'part_time', 'contract', 'internship');

-- CreateEnum
CREATE TYPE "MedicineForm" AS ENUM ('tablet', 'capsule', 'syrup', 'suspension', 'injection', 'ointment', 'cream', 'gel', 'drops', 'inhaler', 'powder', 'sachet', 'solution', 'device', 'other');

-- CreateEnum
CREATE TYPE "Urgency" AS ENUM ('routine', 'urgent', 'emergency');

-- CreateEnum
CREATE TYPE "Locale" AS ENUM ('te', 'en');

-- CreateEnum
CREATE TYPE "Gender" AS ENUM ('male', 'female', 'other', 'unspecified');

-- CreateEnum
CREATE TYPE "PublishStatus" AS ENUM ('draft', 'published', 'archived');

-- CreateEnum
CREATE TYPE "Channel" AS ENUM ('whatsapp', 'sms', 'email', 'push', 'web', 'portal', 'counter', 'phone', 'qr');

-- CreateEnum
CREATE TYPE "UserStatus" AS ENUM ('active', 'disabled');

-- CreateEnum
CREATE TYPE "OtpPurpose" AS ENUM ('login', 'report_access', 'data_request');

-- CreateEnum
CREATE TYPE "AvStatus" AS ENUM ('pending', 'clean', 'infected', 'not_scanned');

-- CreateEnum
CREATE TYPE "FilePurpose" AS ENUM ('media', 'prescription', 'lab_report', 'resume', 'application_document', 'receipt', 'notice', 'export');

-- CreateEnum
CREATE TYPE "FamilyRelation" AS ENUM ('self', 'spouse', 'child', 'parent', 'sibling', 'other');

-- CreateEnum
CREATE TYPE "ConsentPurpose" AS ENUM ('treatment', 'communication_whatsapp', 'communication_sms', 'marketing', 'referral_status_sharing', 'testimonial', 'photo', 'research', 'data_processing');

-- CreateEnum
CREATE TYPE "DataRequestType" AS ENUM ('export', 'correct', 'delete');

-- CreateEnum
CREATE TYPE "DataRequestStatus" AS ENUM ('received', 'in_progress', 'completed', 'rejected');

-- CreateEnum
CREATE TYPE "SchemeKind" AS ENUM ('government', 'employer', 'insurance');

-- CreateEnum
CREATE TYPE "FaqScope" AS ENUM ('general', 'department', 'doctor', 'service', 'college');

-- CreateEnum
CREATE TYPE "JobApplicationStatus" AS ENUM ('received', 'shortlisted', 'interview', 'rejected', 'hired');

-- CreateEnum
CREATE TYPE "CallbackKind" AS ENUM ('estimate', 'outstation', 'contact', 'referrer');

-- CreateEnum
CREATE TYPE "CallbackStatus" AS ENUM ('received', 'called', 'closed');

-- CreateEnum
CREATE TYPE "ContentBlockType" AS ENUM ('richtext', 'plain', 'list', 'table');

-- CreateEnum
CREATE TYPE "ContentVersionStatus" AS ENUM ('draft', 'published', 'superseded');

-- CreateEnum
CREATE TYPE "AppointmentStatus" AS ENUM ('booked', 'checked_in', 'in_consult', 'completed', 'no_show', 'cancelled');

-- CreateEnum
CREATE TYPE "BookingSource" AS ENUM ('web', 'whatsapp', 'call', 'walkin', 'referral', 'reception', 'portal');

-- CreateEnum
CREATE TYPE "WaitlistStatus" AS ENUM ('waiting', 'offered', 'booked', 'expired');

-- CreateEnum
CREATE TYPE "QueueTokenStatus" AS ENUM ('waiting', 'called', 'serving', 'skipped', 'done');

-- CreateEnum
CREATE TYPE "VisitType" AS ENUM ('opd', 'walkin', 'emergency', 'camp');

-- CreateEnum
CREATE TYPE "VisitStatus" AS ENUM ('open', 'completed', 'cancelled');

-- CreateEnum
CREATE TYPE "ClinicalOrderType" AS ENUM ('lab', 'pharmacy');

-- CreateEnum
CREATE TYPE "FollowUpStatus" AS ENUM ('pending', 'booked', 'done', 'missed');

-- CreateEnum
CREATE TYPE "LabOrderSource" AS ENUM ('doctor', 'store', 'reception');

-- CreateEnum
CREATE TYPE "LabOrderStatus" AS ENUM ('created', 'awaiting_payment', 'scheduled', 'sample_collected', 'processing', 'result_entered', 'verified', 'released', 'cancelled');

-- CreateEnum
CREATE TYPE "LabOrderItemStatus" AS ENUM ('pending', 'in_progress', 'done', 'cancelled');

-- CreateEnum
CREATE TYPE "SampleStatus" AS ENUM ('pending', 'collected', 'received', 'rejected');

-- CreateEnum
CREATE TYPE "StockMovementType" AS ENUM ('receive', 'sale', 'adjust', 'expire', 'return');

-- CreateEnum
CREATE TYPE "PharmacyOrderSource" AS ENUM ('prescription', 'store', 'counter');

-- CreateEnum
CREATE TYPE "PharmacyOrderStatus" AS ENUM ('created', 'rx_pending', 'rx_verified', 'rx_rejected', 'awaiting_payment', 'paid', 'ready', 'collected', 'cancelled', 'expired');

-- CreateEnum
CREATE TYPE "BillStatus" AS ENUM ('open', 'partially_paid', 'paid', 'cancelled', 'refunded');

-- CreateEnum
CREATE TYPE "BillLineType" AS ENUM ('consultation', 'test', 'medicine', 'package', 'other');

-- CreateEnum
CREATE TYPE "PaymentMethod" AS ENUM ('upi', 'card', 'netbanking', 'cash', 'counter', 'scheme');

-- CreateEnum
CREATE TYPE "PaymentStatus" AS ENUM ('succeeded', 'failed', 'refunded', 'partially_refunded');

-- CreateEnum
CREATE TYPE "PaymentProvider" AS ENUM ('mock', 'razorpay');

-- CreateEnum
CREATE TYPE "RefundStatus" AS ENUM ('pending', 'succeeded', 'failed');

-- CreateEnum
CREATE TYPE "PaymentIntentStatus" AS ENUM ('created', 'pending', 'succeeded', 'failed', 'cancelled', 'expired');

-- CreateEnum
CREATE TYPE "ClaimStatus" AS ENUM ('draft', 'submitted', 'query', 'approved', 'rejected', 'settled');

-- CreateEnum
CREATE TYPE "StoreKind" AS ENUM ('lab', 'pharmacy');

-- CreateEnum
CREATE TYPE "CartStatus" AS ENUM ('active', 'converted', 'abandoned');

-- CreateEnum
CREATE TYPE "PayMode" AS ENUM ('online', 'counter');

-- CreateEnum
CREATE TYPE "StoreOrderStatus" AS ENUM ('created', 'awaiting_payment', 'confirmed', 'in_progress', 'ready', 'completed', 'cancelled', 'expired');

-- CreateEnum
CREATE TYPE "AmbulanceStatus" AS ENUM ('received', 'dispatched', 'arrived', 'completed', 'cancelled');

-- CreateEnum
CREATE TYPE "VehicleType" AS ENUM ('BLS', 'ALS');

-- CreateEnum
CREATE TYPE "VehicleStatus" AS ENUM ('available', 'on_trip', 'maintenance', 'inactive');

-- CreateEnum
CREATE TYPE "DriverStatus" AS ENUM ('on_duty', 'off_duty', 'inactive');

-- CreateEnum
CREATE TYPE "ReferralStatus" AS ENUM ('submitted', 'accepted', 'registered', 'seen', 'closed', 'rejected');

-- CreateEnum
CREATE TYPE "ReferrerKind" AS ENUM ('doctor', 'clinic');

-- CreateEnum
CREATE TYPE "ComplaintStatus" AS ENUM ('open', 'in_progress', 'resolved', 'closed');

-- CreateEnum
CREATE TYPE "CourseLevel" AS ENUM ('ug', 'pg', 'superspeciality', 'nursing', 'paramedical', 'pharmacy', 'other');

-- CreateEnum
CREATE TYPE "EnquiryStatus" AS ENUM ('new', 'contacted', 'closed');

-- CreateEnum
CREATE TYPE "ApplicationStatus" AS ENUM ('draft', 'submitted', 'under_review', 'shortlisted', 'rejected', 'admitted', 'withdrawn');

-- CreateEnum
CREATE TYPE "BloodGroup" AS ENUM ('A_POS', 'A_NEG', 'B_POS', 'B_NEG', 'AB_POS', 'AB_NEG', 'O_POS', 'O_NEG');

-- CreateEnum
CREATE TYPE "BloodRequestStatus" AS ENUM ('received', 'arranging', 'fulfilled', 'closed');

-- CreateEnum
CREATE TYPE "MessageChannel" AS ENUM ('whatsapp', 'sms', 'email', 'push');

-- CreateEnum
CREATE TYPE "MessageStatus" AS ENUM ('queued', 'sent', 'delivered', 'failed', 'dead', 'suppressed');

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "email" TEXT,
    "username" TEXT,
    "mobile" TEXT,
    "passwordHash" TEXT,
    "displayName" TEXT NOT NULL,
    "status" "UserStatus" NOT NULL DEFAULT 'active',
    "failedLoginCount" INTEGER NOT NULL DEFAULT 0,
    "lockedUntil" TIMESTAMP(3),
    "lastLoginAt" TIMESTAMP(3),
    "preferredLocale" "Locale" NOT NULL DEFAULT 'te',
    "patientId" TEXT,
    "doctorId" TEXT,
    "referrerId" TEXT,
    "mock" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Role" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "nameEn" TEXT NOT NULL,
    "nameTe" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Role_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Permission" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "description" TEXT NOT NULL,

    CONSTRAINT "Permission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserRole" (
    "userId" TEXT NOT NULL,
    "roleId" TEXT NOT NULL,
    "grantedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "grantedById" TEXT,

    CONSTRAINT "UserRole_pkey" PRIMARY KEY ("userId","roleId")
);

-- CreateTable
CREATE TABLE "RolePermission" (
    "roleId" TEXT NOT NULL,
    "permissionId" TEXT NOT NULL,

    CONSTRAINT "RolePermission_pkey" PRIMARY KEY ("roleId","permissionId")
);

-- CreateTable
CREATE TABLE "Session" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "portal" "Portal" NOT NULL,
    "refreshTokenHash" TEXT NOT NULL,
    "rotatedFromId" TEXT,
    "familyId" TEXT,
    "userAgent" TEXT,
    "ip" TEXT,
    "deviceLabel" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "revokeReason" TEXT,

    CONSTRAINT "Session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LoginAttempt" (
    "id" TEXT NOT NULL,
    "identifier" TEXT NOT NULL,
    "userId" TEXT,
    "ip" TEXT,
    "success" BOOLEAN NOT NULL,
    "reason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LoginAttempt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PatientOtp" (
    "id" TEXT NOT NULL,
    "mobile" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "purpose" "OtpPurpose" NOT NULL DEFAULT 'login',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "consumedAt" TIMESTAMP(3),
    "ip" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PatientOtp_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TotpSecret" (
    "userId" TEXT NOT NULL,
    "secretEnc" TEXT NOT NULL,
    "keyId" TEXT NOT NULL,
    "enabledAt" TIMESTAMP(3),
    "lastUsedStep" BIGINT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TotpSecret_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "AuthExchangeCode" (
    "id" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "targetPortal" "Portal" NOT NULL,
    "sourceSessionId" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuthExchangeCode_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FileObject" (
    "id" TEXT NOT NULL,
    "bucket" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "originalName" TEXT,
    "sizeBytes" INTEGER NOT NULL,
    "sha256" TEXT,
    "purpose" "FilePurpose" NOT NULL,
    "avStatus" "AvStatus" NOT NULL DEFAULT 'pending',
    "encrypted" BOOLEAN NOT NULL DEFAULT false,
    "ownerUserId" TEXT,
    "mock" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "uploadedAt" TIMESTAMP(3),
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "FileObject_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IdempotencyRecord" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "route" TEXT NOT NULL,
    "actorKey" TEXT NOT NULL,
    "requestHash" TEXT NOT NULL,
    "statusCode" INTEGER,
    "responseBody" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "IdempotencyRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Patient" (
    "id" TEXT NOT NULL,
    "uhid" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "nameTe" TEXT,
    "dob" DATE,
    "ageYears" INTEGER,
    "gender" "Gender" NOT NULL DEFAULT 'unspecified',
    "mobile" TEXT,
    "altMobile" TEXT,
    "email" TEXT,
    "addressLine" TEXT,
    "villageTown" TEXT,
    "district" TEXT,
    "pincode" VARCHAR(6),
    "aadhaarLast4" CHAR(4),
    "aadhaarConsentAt" TIMESTAMP(3),
    "preferredLocale" "Locale" NOT NULL DEFAULT 'te',
    "mergedIntoId" TEXT,
    "erasedAt" TIMESTAMP(3),
    "mock" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Patient_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PatientSchemeCard" (
    "id" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "schemeId" TEXT,
    "insurerId" TEXT,
    "cardRef" TEXT NOT NULL,
    "holderName" TEXT,
    "validTo" DATE,
    "mock" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PatientSchemeCard_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FamilyLink" (
    "id" TEXT NOT NULL,
    "ownerPatientId" TEXT NOT NULL,
    "memberPatientId" TEXT NOT NULL,
    "relation" "FamilyRelation" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "mock" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "FamilyLink_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Consent" (
    "id" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "purpose" "ConsentPurpose" NOT NULL,
    "textVersion" TEXT NOT NULL,
    "locale" "Locale" NOT NULL,
    "channel" "Channel" NOT NULL,
    "givenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "withdrawnAt" TIMESTAMP(3),
    "active" BOOLEAN DEFAULT true,
    "ip" TEXT,
    "mock" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "Consent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DataRequest" (
    "id" TEXT NOT NULL,
    "refCode" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "type" "DataRequestType" NOT NULL,
    "status" "DataRequestStatus" NOT NULL DEFAULT 'received',
    "details" TEXT,
    "resolution" TEXT,
    "resolvedById" TEXT,
    "resolvedAt" TIMESTAMP(3),
    "dueAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "mock" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "DataRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MediaAsset" (
    "id" TEXT NOT NULL,
    "fileId" TEXT NOT NULL,
    "altTe" TEXT NOT NULL,
    "altEn" TEXT NOT NULL,
    "focalX" DOUBLE PRECISION NOT NULL DEFAULT 0.5,
    "focalY" DOUBLE PRECISION NOT NULL DEFAULT 0.5,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "variants" JSONB,
    "category" TEXT,
    "mock" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MediaAsset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Department" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "nameTe" TEXT NOT NULL,
    "nameEn" TEXT NOT NULL,
    "summaryTe" TEXT NOT NULL,
    "summaryEn" TEXT NOT NULL,
    "overviewTe" TEXT,
    "overviewEn" TEXT,
    "conditions" JSONB,
    "technology" JSONB,
    "categoryKey" TEXT NOT NULL,
    "iconKey" TEXT,
    "opdPhone" TEXT,
    "heroMediaId" TEXT,
    "hodDoctorId" TEXT,
    "featured" BOOLEAN NOT NULL DEFAULT false,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "status" "PublishStatus" NOT NULL DEFAULT 'draft',
    "publishedAt" TIMESTAMP(3),
    "mock" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Department_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Doctor" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "nameTe" TEXT NOT NULL,
    "nameEn" TEXT NOT NULL,
    "designationTe" TEXT,
    "designationEn" TEXT,
    "gender" "Gender" NOT NULL DEFAULT 'unspecified',
    "qualificationsTe" TEXT NOT NULL,
    "qualificationsEn" TEXT NOT NULL,
    "registrationNo" TEXT,
    "registrationCouncilTe" TEXT,
    "registrationCouncilEn" TEXT,
    "experienceYears" INTEGER NOT NULL DEFAULT 0,
    "languages" TEXT[],
    "aboutTe" TEXT,
    "aboutEn" TEXT,
    "expertise" JSONB,
    "procedures" JSONB,
    "education" JSONB,
    "consultationFeePaise" INTEGER NOT NULL DEFAULT 0,
    "photoMediaId" TEXT,
    "featured" BOOLEAN NOT NULL DEFAULT false,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "status" "PublishStatus" NOT NULL DEFAULT 'draft',
    "publishedAt" TIMESTAMP(3),
    "mock" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Doctor_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DoctorDepartment" (
    "doctorId" TEXT NOT NULL,
    "departmentId" TEXT NOT NULL,
    "isPrimary" BOOLEAN,

    CONSTRAINT "DoctorDepartment_pkey" PRIMARY KEY ("doctorId","departmentId")
);

-- CreateTable
CREATE TABLE "DoctorSchedule" (
    "id" TEXT NOT NULL,
    "doctorId" TEXT NOT NULL,
    "departmentId" TEXT NOT NULL,
    "weekday" INTEGER NOT NULL,
    "startMinute" INTEGER NOT NULL,
    "endMinute" INTEGER NOT NULL,
    "room" TEXT NOT NULL,
    "floorTe" TEXT NOT NULL,
    "floorEn" TEXT NOT NULL,
    "slotMinutes" INTEGER NOT NULL DEFAULT 10,
    "maxTokens" INTEGER NOT NULL DEFAULT 40,
    "validFrom" DATE,
    "validTo" DATE,
    "mock" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DoctorSchedule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DoctorLeave" (
    "id" TEXT NOT NULL,
    "doctorId" TEXT NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "reasonTe" TEXT,
    "reasonEn" TEXT,
    "createdById" TEXT,
    "mock" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DoctorLeave_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Holiday" (
    "id" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "nameTe" TEXT NOT NULL,
    "nameEn" TEXT NOT NULL,
    "emergencyOnly" BOOLEAN NOT NULL DEFAULT true,
    "mock" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Holiday_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ServiceCategory" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "nameTe" TEXT NOT NULL,
    "nameEn" TEXT NOT NULL,
    "iconKey" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "mock" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "ServiceCategory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Service" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,
    "departmentId" TEXT,
    "nameTe" TEXT NOT NULL,
    "nameEn" TEXT NOT NULL,
    "summaryTe" TEXT NOT NULL,
    "summaryEn" TEXT NOT NULL,
    "whoNeedsTe" TEXT,
    "whoNeedsEn" TEXT,
    "howDoneTe" TEXT,
    "howDoneEn" TEXT,
    "preparationTe" TEXT,
    "preparationEn" TEXT,
    "aftercareTe" TEXT,
    "aftercareEn" TEXT,
    "stayTe" TEXT,
    "stayEn" TEXT,
    "schemeCoverageTe" TEXT,
    "schemeCoverageEn" TEXT,
    "priceMinPaise" INTEGER,
    "priceMaxPaise" INTEGER,
    "procedureChips" JSONB,
    "heroMediaId" TEXT,
    "featured" BOOLEAN NOT NULL DEFAULT false,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "status" "PublishStatus" NOT NULL DEFAULT 'draft',
    "publishedAt" TIMESTAMP(3),
    "mock" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Service_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ServiceDoctor" (
    "serviceId" TEXT NOT NULL,
    "doctorId" TEXT NOT NULL,

    CONSTRAINT "ServiceDoctor_pkey" PRIMARY KEY ("serviceId","doctorId")
);

-- CreateTable
CREATE TABLE "ServiceLabTest" (
    "serviceId" TEXT NOT NULL,
    "labTestId" TEXT NOT NULL,

    CONSTRAINT "ServiceLabTest_pkey" PRIMARY KEY ("serviceId","labTestId")
);

-- CreateTable
CREATE TABLE "Package" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "nameTe" TEXT NOT NULL,
    "nameEn" TEXT NOT NULL,
    "purposeKey" TEXT NOT NULL,
    "summaryTe" TEXT NOT NULL,
    "summaryEn" TEXT NOT NULL,
    "whoForTe" TEXT,
    "whoForEn" TEXT,
    "stepsTe" TEXT,
    "stepsEn" TEXT,
    "pricePaise" INTEGER NOT NULL,
    "mrpPaise" INTEGER,
    "fastingHours" INTEGER,
    "reportHours" INTEGER,
    "heroMediaId" TEXT,
    "featured" BOOLEAN NOT NULL DEFAULT false,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "status" "PublishStatus" NOT NULL DEFAULT 'draft',
    "publishedAt" TIMESTAMP(3),
    "mock" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Package_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PackageItem" (
    "id" TEXT NOT NULL,
    "packageId" TEXT NOT NULL,
    "labTestId" TEXT,
    "groupTe" TEXT NOT NULL,
    "groupEn" TEXT NOT NULL,
    "labelTe" TEXT,
    "labelEn" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "PackageItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PackageDepartment" (
    "packageId" TEXT NOT NULL,
    "departmentId" TEXT NOT NULL,

    CONSTRAINT "PackageDepartment_pkey" PRIMARY KEY ("packageId","departmentId")
);

-- CreateTable
CREATE TABLE "LabCategory" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "nameTe" TEXT NOT NULL,
    "nameEn" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "mock" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "LabCategory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LabTest" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,
    "nameTe" TEXT NOT NULL,
    "nameEn" TEXT NOT NULL,
    "synonyms" TEXT[],
    "sampleTypeTe" TEXT NOT NULL,
    "sampleTypeEn" TEXT NOT NULL,
    "preparationTe" TEXT,
    "preparationEn" TEXT,
    "fastingHours" INTEGER,
    "turnaroundHours" INTEGER NOT NULL,
    "pricePaise" INTEGER NOT NULL,
    "status" "PublishStatus" NOT NULL DEFAULT 'draft',
    "publishedAt" TIMESTAMP(3),
    "mock" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LabTest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Scheme" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "kind" "SchemeKind" NOT NULL,
    "nameTe" TEXT NOT NULL,
    "nameEn" TEXT NOT NULL,
    "summaryTe" TEXT NOT NULL,
    "summaryEn" TEXT NOT NULL,
    "eligibilityTe" TEXT,
    "eligibilityEn" TEXT,
    "documentsTe" TEXT,
    "documentsEn" TEXT,
    "helpdeskPhone" TEXT,
    "logoMediaId" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "status" "PublishStatus" NOT NULL DEFAULT 'draft',
    "publishedAt" TIMESTAMP(3),
    "mock" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Scheme_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Insurer" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "nameTe" TEXT NOT NULL,
    "nameEn" TEXT NOT NULL,
    "tpaName" TEXT,
    "cashless" BOOLEAN NOT NULL DEFAULT true,
    "logoMediaId" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "status" "PublishStatus" NOT NULL DEFAULT 'draft',
    "publishedAt" TIMESTAMP(3),
    "mock" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Insurer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Faq" (
    "id" TEXT NOT NULL,
    "scope" "FaqScope" NOT NULL,
    "groupKey" TEXT NOT NULL,
    "departmentId" TEXT,
    "doctorId" TEXT,
    "serviceId" TEXT,
    "questionTe" TEXT NOT NULL,
    "questionEn" TEXT NOT NULL,
    "answerTe" TEXT NOT NULL,
    "answerEn" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "status" "PublishStatus" NOT NULL DEFAULT 'draft',
    "publishedAt" TIMESTAMP(3),
    "mock" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Faq_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Banner" (
    "id" TEXT NOT NULL,
    "placement" TEXT NOT NULL,
    "titleTe" TEXT NOT NULL,
    "titleEn" TEXT NOT NULL,
    "bodyTe" TEXT,
    "bodyEn" TEXT,
    "ctaLabelTe" TEXT,
    "ctaLabelEn" TEXT,
    "ctaHref" TEXT,
    "mediaId" TEXT,
    "startsAt" TIMESTAMP(3),
    "endsAt" TIMESTAMP(3),
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "status" "PublishStatus" NOT NULL DEFAULT 'draft',
    "publishedAt" TIMESTAMP(3),
    "mock" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Banner_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PopupRule" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "delaySeconds" INTEGER NOT NULL DEFAULT 15,
    "pathsInclude" TEXT[],
    "pathsExclude" TEXT[],
    "status" "PublishStatus" NOT NULL DEFAULT 'draft',
    "publishedAt" TIMESTAMP(3),
    "mock" BOOLEAN NOT NULL DEFAULT false,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PopupRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GalleryItem" (
    "id" TEXT NOT NULL,
    "mediaId" TEXT NOT NULL,
    "site" TEXT NOT NULL DEFAULT 'hospital',
    "category" TEXT NOT NULL,
    "captionTe" TEXT,
    "captionEn" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "status" "PublishStatus" NOT NULL DEFAULT 'draft',
    "publishedAt" TIMESTAMP(3),
    "mock" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GalleryItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Camp" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "titleTe" TEXT NOT NULL,
    "titleEn" TEXT NOT NULL,
    "descriptionTe" TEXT NOT NULL,
    "descriptionEn" TEXT NOT NULL,
    "venueTe" TEXT NOT NULL,
    "venueEn" TEXT NOT NULL,
    "townTe" TEXT NOT NULL,
    "townEn" TEXT NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "capacity" INTEGER,
    "mediaId" TEXT,
    "status" "PublishStatus" NOT NULL DEFAULT 'draft',
    "publishedAt" TIMESTAMP(3),
    "mock" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Camp_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CampRegistration" (
    "id" TEXT NOT NULL,
    "campId" TEXT NOT NULL,
    "patientId" TEXT,
    "name" TEXT NOT NULL,
    "mobile" TEXT NOT NULL,
    "ageYears" INTEGER,
    "consentAt" TIMESTAMP(3),
    "mock" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CampRegistration_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Job" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "titleTe" TEXT NOT NULL,
    "titleEn" TEXT NOT NULL,
    "departmentTe" TEXT NOT NULL,
    "departmentEn" TEXT NOT NULL,
    "descriptionTe" TEXT NOT NULL,
    "descriptionEn" TEXT NOT NULL,
    "requirementsTe" TEXT,
    "requirementsEn" TEXT,
    "locationTe" TEXT NOT NULL,
    "locationEn" TEXT NOT NULL,
    "employmentType" "EmploymentType" NOT NULL,
    "openings" INTEGER NOT NULL DEFAULT 1,
    "closesAt" TIMESTAMP(3),
    "status" "PublishStatus" NOT NULL DEFAULT 'draft',
    "publishedAt" TIMESTAMP(3),
    "mock" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Job_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JobApplication" (
    "id" TEXT NOT NULL,
    "jobId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "mobile" TEXT NOT NULL,
    "email" TEXT,
    "resumeFileId" TEXT,
    "coverNote" TEXT,
    "status" "JobApplicationStatus" NOT NULL DEFAULT 'received',
    "mock" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "JobApplication_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CallbackRequest" (
    "id" TEXT NOT NULL,
    "refCode" TEXT NOT NULL,
    "kind" "CallbackKind" NOT NULL,
    "name" TEXT NOT NULL,
    "mobile" TEXT NOT NULL,
    "town" TEXT,
    "serviceId" TEXT,
    "message" TEXT,
    "locale" "Locale" NOT NULL DEFAULT 'te',
    "status" "CallbackStatus" NOT NULL DEFAULT 'received',
    "note" TEXT,
    "handledById" TEXT,
    "handledAt" TIMESTAMP(3),
    "consentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "mock" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "CallbackRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Testimonial" (
    "id" TEXT NOT NULL,
    "displayNameTe" TEXT NOT NULL,
    "displayNameEn" TEXT NOT NULL,
    "quoteTe" TEXT NOT NULL,
    "quoteEn" TEXT NOT NULL,
    "departmentId" TEXT,
    "mediaId" TEXT,
    "consentGiven" BOOLEAN NOT NULL DEFAULT false,
    "consentRef" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "status" "PublishStatus" NOT NULL DEFAULT 'draft',
    "publishedAt" TIMESTAMP(3),
    "mock" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Testimonial_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Accreditation" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "site" TEXT NOT NULL DEFAULT 'hospital',
    "nameTe" TEXT NOT NULL,
    "nameEn" TEXT NOT NULL,
    "issuerTe" TEXT NOT NULL,
    "issuerEn" TEXT NOT NULL,
    "confirmed" BOOLEAN NOT NULL DEFAULT false,
    "confirmedAt" TIMESTAMP(3),
    "validTo" DATE,
    "logoMediaId" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "mock" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Accreditation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Page" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "site" TEXT NOT NULL DEFAULT 'hospital',
    "titleTe" TEXT NOT NULL,
    "titleEn" TEXT NOT NULL,
    "metaDescTe" TEXT,
    "metaDescEn" TEXT,
    "status" "PublishStatus" NOT NULL DEFAULT 'draft',
    "publishedAt" TIMESTAMP(3),
    "mock" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Page_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContentBlock" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "pageId" TEXT,
    "type" "ContentBlockType" NOT NULL DEFAULT 'richtext',
    "te" TEXT NOT NULL,
    "en" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "status" "PublishStatus" NOT NULL DEFAULT 'draft',
    "publishedAt" TIMESTAMP(3),
    "mock" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ContentBlock_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContentVersion" (
    "id" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "data" JSONB NOT NULL,
    "status" "ContentVersionStatus" NOT NULL DEFAULT 'draft',
    "previewToken" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "publishedAt" TIMESTAMP(3),
    "publishedById" TEXT,

    CONSTRAINT "ContentVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Appointment" (
    "id" TEXT NOT NULL,
    "referenceCode" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "departmentId" TEXT NOT NULL,
    "doctorId" TEXT,
    "slotStart" TIMESTAMP(3) NOT NULL,
    "slotEnd" TIMESTAMP(3) NOT NULL,
    "activeSlot" BOOLEAN DEFAULT true,
    "source" "BookingSource" NOT NULL,
    "status" "AppointmentStatus" NOT NULL DEFAULT 'booked',
    "reason" TEXT,
    "rescheduledFromId" TEXT,
    "checkedInAt" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),
    "cancelReason" TEXT,
    "leaveFlaggedAt" TIMESTAMP(3),
    "createdById" TEXT,
    "mock" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Appointment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Waitlist" (
    "id" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "departmentId" TEXT NOT NULL,
    "doctorId" TEXT,
    "preferredDate" DATE NOT NULL,
    "status" "WaitlistStatus" NOT NULL DEFAULT 'waiting',
    "offeredAt" TIMESTAMP(3),
    "mock" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Waitlist_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QueueToken" (
    "id" TEXT NOT NULL,
    "departmentId" TEXT NOT NULL,
    "serviceDate" DATE NOT NULL,
    "number" INTEGER NOT NULL,
    "patientId" TEXT,
    "appointmentId" TEXT,
    "doctorId" TEXT,
    "visitId" TEXT,
    "status" "QueueTokenStatus" NOT NULL DEFAULT 'waiting',
    "counter" TEXT,
    "alertOptIn" BOOLEAN NOT NULL DEFAULT false,
    "alertSentAt" TIMESTAMP(3),
    "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "calledAt" TIMESTAMP(3),
    "servingAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "skippedAt" TIMESTAMP(3),
    "mock" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "QueueToken_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QueueStat" (
    "id" TEXT NOT NULL,
    "departmentId" TEXT NOT NULL,
    "serviceDate" DATE NOT NULL,
    "avgConsultSeconds" INTEGER NOT NULL,
    "sampleSize" INTEGER NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "QueueStat_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Visit" (
    "id" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "appointmentId" TEXT,
    "departmentId" TEXT NOT NULL,
    "doctorId" TEXT,
    "type" "VisitType" NOT NULL,
    "status" "VisitStatus" NOT NULL DEFAULT 'open',
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),
    "mock" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "Visit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ConsultationNote" (
    "id" TEXT NOT NULL,
    "visitId" TEXT NOT NULL,
    "authorUserId" TEXT NOT NULL,
    "bodyEnc" TEXT NOT NULL,
    "keyId" TEXT NOT NULL,
    "mock" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ConsultationNote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Order" (
    "id" TEXT NOT NULL,
    "visitId" TEXT,
    "patientId" TEXT NOT NULL,
    "type" "ClinicalOrderType" NOT NULL,
    "orderedById" TEXT NOT NULL,
    "notes" TEXT,
    "mock" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Order_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Prescription" (
    "id" TEXT NOT NULL,
    "visitId" TEXT,
    "patientId" TEXT NOT NULL,
    "doctorId" TEXT,
    "uploadFileId" TEXT,
    "notesTe" TEXT,
    "notesEn" TEXT,
    "mock" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Prescription_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PrescriptionItem" (
    "id" TEXT NOT NULL,
    "prescriptionId" TEXT NOT NULL,
    "medicineId" TEXT,
    "freeText" TEXT,
    "dose" TEXT NOT NULL,
    "frequency" TEXT NOT NULL,
    "durationDays" INTEGER NOT NULL,
    "quantity" INTEGER NOT NULL,
    "instructionsTe" TEXT,
    "instructionsEn" TEXT,

    CONSTRAINT "PrescriptionItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FollowUp" (
    "id" TEXT NOT NULL,
    "visitId" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "dueDate" DATE NOT NULL,
    "noteTe" TEXT,
    "noteEn" TEXT,
    "status" "FollowUpStatus" NOT NULL DEFAULT 'pending',
    "remindedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FollowUp_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LabOrder" (
    "id" TEXT NOT NULL,
    "orderNo" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "source" "LabOrderSource" NOT NULL,
    "clinicalOrderId" TEXT,
    "storeOrderId" TEXT,
    "status" "LabOrderStatus" NOT NULL DEFAULT 'created',
    "priority" TEXT NOT NULL DEFAULT 'routine',
    "slotStart" TIMESTAMP(3),
    "rxFileId" TEXT,
    "collectedAt" TIMESTAMP(3),
    "receivedAt" TIMESTAMP(3),
    "resultEnteredAt" TIMESTAMP(3),
    "verifiedAt" TIMESTAMP(3),
    "releasedAt" TIMESTAMP(3),
    "mock" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LabOrder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LabOrderItem" (
    "id" TEXT NOT NULL,
    "labOrderId" TEXT NOT NULL,
    "labTestId" TEXT,
    "packageId" TEXT,
    "pricePaise" INTEGER NOT NULL,
    "status" "LabOrderItemStatus" NOT NULL DEFAULT 'pending',

    CONSTRAINT "LabOrderItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Sample" (
    "id" TEXT NOT NULL,
    "barcode" TEXT NOT NULL,
    "labOrderId" TEXT NOT NULL,
    "sampleType" TEXT NOT NULL,
    "status" "SampleStatus" NOT NULL DEFAULT 'pending',
    "collectedById" TEXT,
    "collectedAt" TIMESTAMP(3),
    "rejectedReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Sample_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LabResult" (
    "id" TEXT NOT NULL,
    "labOrderItemId" TEXT NOT NULL,
    "valuesEnc" TEXT NOT NULL,
    "keyId" TEXT NOT NULL,
    "mock" BOOLEAN NOT NULL DEFAULT false,
    "enteredById" TEXT NOT NULL,
    "enteredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "verifiedById" TEXT,
    "verifiedAt" TIMESTAMP(3),

    CONSTRAINT "LabResult_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LabReport" (
    "id" TEXT NOT NULL,
    "labOrderId" TEXT NOT NULL,
    "fileId" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "verifiedById" TEXT,
    "verifiedAt" TIMESTAMP(3),
    "releasedById" TEXT,
    "releasedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LabReport_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LabConsumable" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "unit" TEXT NOT NULL,
    "qty" INTEGER NOT NULL DEFAULT 0,
    "reorderLevel" INTEGER NOT NULL DEFAULT 0,
    "mock" BOOLEAN NOT NULL DEFAULT false,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LabConsumable_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LabConsumableMovement" (
    "id" TEXT NOT NULL,
    "consumableId" TEXT NOT NULL,
    "delta" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "actorUserId" TEXT,
    "mock" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LabConsumableMovement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Medicine" (
    "id" TEXT NOT NULL,
    "sku" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "genericName" TEXT NOT NULL,
    "brandName" TEXT NOT NULL,
    "brandNameTe" TEXT NOT NULL,
    "strength" TEXT NOT NULL,
    "form" "MedicineForm" NOT NULL,
    "packSize" TEXT,
    "rxRequired" BOOLEAN NOT NULL DEFAULT true,
    "scheduleClass" TEXT,
    "hsnCode" TEXT NOT NULL,
    "gstRateBp" INTEGER NOT NULL,
    "mrpPaise" INTEGER NOT NULL,
    "reorderLevel" INTEGER NOT NULL DEFAULT 0,
    "descriptionTe" TEXT,
    "descriptionEn" TEXT,
    "status" "PublishStatus" NOT NULL DEFAULT 'draft',
    "publishedAt" TIMESTAMP(3),
    "mock" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Medicine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StockBatch" (
    "id" TEXT NOT NULL,
    "medicineId" TEXT NOT NULL,
    "batchNo" TEXT NOT NULL,
    "expiryDate" DATE NOT NULL,
    "qty" INTEGER NOT NULL,
    "costPaise" INTEGER NOT NULL,
    "mrpPaise" INTEGER NOT NULL,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "mock" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "StockBatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StockMovement" (
    "id" TEXT NOT NULL,
    "medicineId" TEXT NOT NULL,
    "batchId" TEXT,
    "type" "StockMovementType" NOT NULL,
    "qtyDelta" INTEGER NOT NULL,
    "refType" TEXT,
    "refId" TEXT,
    "reason" TEXT,
    "actorUserId" TEXT,
    "mock" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StockMovement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PharmacyOrder" (
    "id" TEXT NOT NULL,
    "orderNo" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "source" "PharmacyOrderSource" NOT NULL,
    "clinicalOrderId" TEXT,
    "prescriptionId" TEXT,
    "rxFileId" TEXT,
    "storeOrderId" TEXT,
    "status" "PharmacyOrderStatus" NOT NULL DEFAULT 'created',
    "pickupCode" CHAR(6),
    "verifiedById" TEXT,
    "verifiedAt" TIMESTAMP(3),
    "rejectReason" TEXT,
    "readyAt" TIMESTAMP(3),
    "collectedAt" TIMESTAMP(3),
    "mock" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PharmacyOrder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PharmacyOrderItem" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "medicineId" TEXT NOT NULL,
    "qty" INTEGER NOT NULL,
    "unitPricePaise" INTEGER NOT NULL,
    "gstPaise" INTEGER NOT NULL DEFAULT 0,
    "substitutedFromMedicineId" TEXT,

    CONSTRAINT "PharmacyOrderItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Substitution" (
    "id" TEXT NOT NULL,
    "medicineId" TEXT NOT NULL,
    "substituteMedicineId" TEXT NOT NULL,
    "noteTe" TEXT,
    "noteEn" TEXT,
    "approvedById" TEXT,
    "mock" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Substitution_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Bill" (
    "id" TEXT NOT NULL,
    "billNo" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "visitId" TEXT,
    "storeOrderId" TEXT,
    "status" "BillStatus" NOT NULL DEFAULT 'open',
    "totalPaise" INTEGER NOT NULL DEFAULT 0,
    "discountPaise" INTEGER NOT NULL DEFAULT 0,
    "paidPaise" INTEGER NOT NULL DEFAULT 0,
    "refundedPaise" INTEGER NOT NULL DEFAULT 0,
    "mock" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "closedAt" TIMESTAMP(3),

    CONSTRAINT "Bill_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BillLine" (
    "id" TEXT NOT NULL,
    "billId" TEXT NOT NULL,
    "type" "BillLineType" NOT NULL,
    "description" TEXT NOT NULL,
    "refType" TEXT,
    "refId" TEXT,
    "qty" INTEGER NOT NULL DEFAULT 1,
    "unitPricePaise" INTEGER NOT NULL,
    "gstPaise" INTEGER NOT NULL DEFAULT 0,
    "amountPaise" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BillLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentIntent" (
    "id" TEXT NOT NULL,
    "billId" TEXT,
    "storeOrderId" TEXT,
    "provider" "PaymentProvider" NOT NULL,
    "providerRef" TEXT,
    "amountPaise" INTEGER NOT NULL,
    "currency" CHAR(3) NOT NULL DEFAULT 'INR',
    "status" "PaymentIntentStatus" NOT NULL DEFAULT 'created',
    "idempotencyKey" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3),
    "mock" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PaymentIntent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Payment" (
    "id" TEXT NOT NULL,
    "billId" TEXT NOT NULL,
    "intentId" TEXT,
    "method" "PaymentMethod" NOT NULL,
    "amountPaise" INTEGER NOT NULL,
    "status" "PaymentStatus" NOT NULL,
    "receivedById" TEXT,
    "counter" TEXT,
    "mock" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Payment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WebhookEvent" (
    "id" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "providerEventId" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "signatureValid" BOOLEAN NOT NULL,
    "payload" JSONB NOT NULL,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processedAt" TIMESTAMP(3),
    "error" TEXT,

    CONSTRAINT "WebhookEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Refund" (
    "id" TEXT NOT NULL,
    "paymentId" TEXT NOT NULL,
    "amountPaise" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "status" "RefundStatus" NOT NULL DEFAULT 'pending',
    "providerRef" TEXT,
    "createdById" TEXT NOT NULL,
    "mock" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Refund_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Receipt" (
    "id" TEXT NOT NULL,
    "receiptNo" SERIAL NOT NULL,
    "billId" TEXT NOT NULL,
    "paymentId" TEXT,
    "fileId" TEXT,
    "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "mock" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "Receipt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SchemeClaim" (
    "id" TEXT NOT NULL,
    "billId" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "schemeId" TEXT,
    "insurerId" TEXT,
    "claimNo" TEXT,
    "amountClaimedPaise" INTEGER NOT NULL,
    "amountApprovedPaise" INTEGER,
    "status" "ClaimStatus" NOT NULL DEFAULT 'draft',
    "notes" TEXT,
    "submittedAt" TIMESTAMP(3),
    "settledAt" TIMESTAMP(3),
    "mock" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SchemeClaim_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DailyCashClose" (
    "id" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "counter" TEXT NOT NULL,
    "closedById" TEXT NOT NULL,
    "expectedPaise" INTEGER NOT NULL,
    "countedPaise" INTEGER NOT NULL,
    "variancePaise" INTEGER NOT NULL,
    "notes" TEXT,
    "closedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DailyCashClose_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Cart" (
    "id" TEXT NOT NULL,
    "kind" "StoreKind" NOT NULL,
    "userId" TEXT,
    "sessionKey" TEXT,
    "status" "CartStatus" NOT NULL DEFAULT 'active',
    "isActive" BOOLEAN DEFAULT true,
    "rxFileId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Cart_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CartItem" (
    "id" TEXT NOT NULL,
    "cartId" TEXT NOT NULL,
    "labTestId" TEXT,
    "packageId" TEXT,
    "medicineId" TEXT,
    "qty" INTEGER NOT NULL DEFAULT 1,
    "forPatientId" TEXT,
    "addedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CartItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StoreOrder" (
    "id" TEXT NOT NULL,
    "orderNo" TEXT NOT NULL,
    "kind" "StoreKind" NOT NULL,
    "patientId" TEXT NOT NULL,
    "cartId" TEXT,
    "payMode" "PayMode" NOT NULL,
    "status" "StoreOrderStatus" NOT NULL DEFAULT 'created',
    "totalPaise" INTEGER NOT NULL,
    "slotStart" TIMESTAMP(3),
    "contactName" TEXT,
    "contactMobile" TEXT,
    "contactEmail" TEXT,
    "mock" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StoreOrder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Vehicle" (
    "id" TEXT NOT NULL,
    "regNo" TEXT NOT NULL,
    "type" "VehicleType" NOT NULL,
    "status" "VehicleStatus" NOT NULL DEFAULT 'available',
    "mock" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "Vehicle_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Driver" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "mobile" TEXT NOT NULL,
    "status" "DriverStatus" NOT NULL DEFAULT 'on_duty',
    "mock" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "Driver_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AmbulanceRequest" (
    "id" TEXT NOT NULL,
    "refCode" TEXT NOT NULL,
    "patientId" TEXT,
    "callerName" TEXT NOT NULL,
    "callerMobile" TEXT NOT NULL,
    "lat" DECIMAL(9,6),
    "lng" DECIMAL(9,6),
    "locationText" TEXT NOT NULL,
    "landmark" TEXT,
    "condition" TEXT,
    "status" "AmbulanceStatus" NOT NULL DEFAULT 'received',
    "vehicleId" TEXT,
    "driverId" TEXT,
    "dispatchedAt" TIMESTAMP(3),
    "arrivedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "mock" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AmbulanceRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Referrer" (
    "id" TEXT NOT NULL,
    "kind" "ReferrerKind" NOT NULL,
    "name" TEXT NOT NULL,
    "clinicName" TEXT,
    "town" TEXT NOT NULL,
    "mobile" TEXT NOT NULL,
    "registrationNo" TEXT,
    "mock" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Referrer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Referral" (
    "id" TEXT NOT NULL,
    "refCode" TEXT NOT NULL,
    "referrerId" TEXT NOT NULL,
    "patientId" TEXT,
    "patientName" TEXT NOT NULL,
    "patientMobile" TEXT NOT NULL,
    "patientAgeYears" INTEGER,
    "departmentId" TEXT,
    "reason" TEXT NOT NULL,
    "status" "ReferralStatus" NOT NULL DEFAULT 'submitted',
    "consentToShareStatus" BOOLEAN NOT NULL DEFAULT false,
    "mock" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Referral_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Feedback" (
    "id" TEXT NOT NULL,
    "departmentId" TEXT,
    "patientId" TEXT,
    "rating" INTEGER NOT NULL,
    "comment" TEXT,
    "channel" "Channel" NOT NULL,
    "contactName" TEXT,
    "contactMobile" TEXT,
    "mock" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Feedback_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Complaint" (
    "id" TEXT NOT NULL,
    "refCode" TEXT NOT NULL,
    "feedbackId" TEXT,
    "departmentId" TEXT,
    "subject" TEXT NOT NULL,
    "details" TEXT NOT NULL,
    "status" "ComplaintStatus" NOT NULL DEFAULT 'open',
    "slaDueAt" TIMESTAMP(3) NOT NULL,
    "assignedToId" TEXT,
    "resolution" TEXT,
    "resolvedAt" TIMESTAMP(3),
    "mock" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Complaint_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CollegeDepartment" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "nameTe" TEXT NOT NULL,
    "nameEn" TEXT NOT NULL,
    "overviewTe" TEXT,
    "overviewEn" TEXT,
    "labsTe" TEXT,
    "labsEn" TEXT,
    "researchTe" TEXT,
    "researchEn" TEXT,
    "heroMediaId" TEXT,
    "hodFacultyId" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "status" "PublishStatus" NOT NULL DEFAULT 'draft',
    "publishedAt" TIMESTAMP(3),
    "mock" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CollegeDepartment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Faculty" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "departmentId" TEXT NOT NULL,
    "nameTe" TEXT NOT NULL,
    "nameEn" TEXT NOT NULL,
    "designationTe" TEXT NOT NULL,
    "designationEn" TEXT NOT NULL,
    "qualificationsTe" TEXT NOT NULL,
    "qualificationsEn" TEXT NOT NULL,
    "photoMediaId" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "status" "PublishStatus" NOT NULL DEFAULT 'draft',
    "publishedAt" TIMESTAMP(3),
    "mock" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Faculty_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Course" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "level" "CourseLevel" NOT NULL,
    "nameTe" TEXT NOT NULL,
    "nameEn" TEXT NOT NULL,
    "durationTe" TEXT NOT NULL,
    "durationEn" TEXT NOT NULL,
    "eligibilityTe" TEXT NOT NULL,
    "eligibilityEn" TEXT NOT NULL,
    "syllabusTe" TEXT,
    "syllabusEn" TEXT,
    "careersTe" TEXT,
    "careersEn" TEXT,
    "scholarshipsTe" TEXT,
    "scholarshipsEn" TEXT,
    "heroMediaId" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "status" "PublishStatus" NOT NULL DEFAULT 'draft',
    "publishedAt" TIMESTAMP(3),
    "mock" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Course_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Intake" (
    "id" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "academicYear" INTEGER NOT NULL,
    "quota" TEXT NOT NULL DEFAULT 'general',
    "seats" INTEGER NOT NULL,
    "annualFeePaise" INTEGER,
    "hostelFeePaise" INTEGER,
    "mock" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Intake_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Enquiry" (
    "id" TEXT NOT NULL,
    "refCode" TEXT NOT NULL,
    "courseId" TEXT,
    "name" TEXT NOT NULL,
    "mobile" TEXT NOT NULL,
    "email" TEXT,
    "message" TEXT,
    "source" TEXT NOT NULL DEFAULT 'web',
    "status" "EnquiryStatus" NOT NULL DEFAULT 'new',
    "mock" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Enquiry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Application" (
    "id" TEXT NOT NULL,
    "appNo" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "applicantName" TEXT NOT NULL,
    "dob" DATE,
    "gender" "Gender" NOT NULL DEFAULT 'unspecified',
    "mobile" TEXT NOT NULL,
    "email" TEXT,
    "address" TEXT,
    "examName" TEXT,
    "examRank" INTEGER,
    "status" "ApplicationStatus" NOT NULL DEFAULT 'draft',
    "submittedAt" TIMESTAMP(3),
    "mock" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Application_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ApplicationDocument" (
    "id" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "fileId" TEXT NOT NULL,
    "docType" TEXT NOT NULL,
    "uploadedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ApplicationDocument_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Notice" (
    "id" TEXT NOT NULL,
    "site" TEXT NOT NULL DEFAULT 'college',
    "category" TEXT NOT NULL,
    "titleTe" TEXT NOT NULL,
    "titleEn" TEXT NOT NULL,
    "bodyTe" TEXT,
    "bodyEn" TEXT,
    "fileId" TEXT,
    "status" "PublishStatus" NOT NULL DEFAULT 'draft',
    "publishedAt" TIMESTAMP(3),
    "mock" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Notice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Event" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "site" TEXT NOT NULL DEFAULT 'college',
    "titleTe" TEXT NOT NULL,
    "titleEn" TEXT NOT NULL,
    "descriptionTe" TEXT NOT NULL,
    "descriptionEn" TEXT NOT NULL,
    "venueTe" TEXT NOT NULL,
    "venueEn" TEXT NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "registrationOpen" BOOLEAN NOT NULL DEFAULT false,
    "capacity" INTEGER,
    "mediaId" TEXT,
    "status" "PublishStatus" NOT NULL DEFAULT 'draft',
    "publishedAt" TIMESTAMP(3),
    "mock" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Event_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EventRegistration" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "mobile" TEXT NOT NULL,
    "email" TEXT,
    "mock" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EventRegistration_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Alumni" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "batchYear" INTEGER NOT NULL,
    "courseId" TEXT,
    "courseName" TEXT NOT NULL,
    "currentRole" TEXT,
    "organisation" TEXT,
    "city" TEXT,
    "consentPublic" BOOLEAN NOT NULL DEFAULT false,
    "mobile" TEXT,
    "email" TEXT,
    "mock" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Alumni_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BloodStock" (
    "id" TEXT NOT NULL,
    "group" "BloodGroup" NOT NULL,
    "units" INTEGER NOT NULL,
    "updatedById" TEXT,
    "mock" BOOLEAN NOT NULL DEFAULT false,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BloodStock_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DonorRegistration" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "mobile" TEXT NOT NULL,
    "group" "BloodGroup" NOT NULL,
    "ageYears" INTEGER NOT NULL,
    "town" TEXT NOT NULL,
    "lastDonatedAt" DATE,
    "consentContact" BOOLEAN NOT NULL DEFAULT true,
    "mock" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DonorRegistration_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BloodRequest" (
    "id" TEXT NOT NULL,
    "refCode" TEXT NOT NULL,
    "patientName" TEXT NOT NULL,
    "group" "BloodGroup" NOT NULL,
    "unitsNeeded" INTEGER NOT NULL,
    "ward" TEXT,
    "contactMobile" TEXT NOT NULL,
    "urgency" "Urgency" NOT NULL DEFAULT 'routine',
    "status" "BloodRequestStatus" NOT NULL DEFAULT 'received',
    "mock" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BloodRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NotificationTemplate" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "channel" "MessageChannel" NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "te" TEXT NOT NULL,
    "en" TEXT NOT NULL,
    "active" BOOLEAN DEFAULT true,
    "providerTemplateId" TEXT,
    "mock" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "NotificationTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Message" (
    "id" TEXT NOT NULL,
    "channel" "MessageChannel" NOT NULL,
    "templateKey" TEXT,
    "patientId" TEXT,
    "toAddress" TEXT NOT NULL,
    "locale" "Locale" NOT NULL,
    "body" TEXT NOT NULL,
    "status" "MessageStatus" NOT NULL DEFAULT 'queued',
    "providerId" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lastError" TEXT,
    "sourceEventId" TEXT,
    "scheduledFor" TIMESTAMP(3),
    "sentAt" TIMESTAMP(3),
    "mock" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Message_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NotificationPreference" (
    "id" TEXT NOT NULL,
    "patientId" TEXT,
    "userId" TEXT,
    "channel" "MessageChannel" NOT NULL,
    "optedOut" BOOLEAN NOT NULL DEFAULT false,
    "quietStart" INTEGER,
    "quietEnd" INTEGER,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "NotificationPreference_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" BIGSERIAL NOT NULL,
    "actorUserId" TEXT,
    "actorRole" TEXT,
    "action" TEXT NOT NULL,
    "entity" TEXT NOT NULL,
    "entityId" TEXT,
    "before" JSONB,
    "after" JSONB,
    "ip" TEXT,
    "userAgent" TEXT,
    "requestId" TEXT,
    "mock" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OutboxEvent" (
    "id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "aggregateType" TEXT NOT NULL,
    "aggregateId" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "publishedAt" TIMESTAMP(3),
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lastError" TEXT,

    CONSTRAINT "OutboxEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProcessedEvent" (
    "consumer" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "processedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProcessedEvent_pkey" PRIMARY KEY ("consumer","eventId")
);

-- CreateTable
CREATE TABLE "DeadLetter" (
    "id" TEXT NOT NULL,
    "consumer" TEXT NOT NULL,
    "eventId" TEXT,
    "jobName" TEXT,
    "payload" JSONB NOT NULL,
    "error" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL,
    "failedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" TIMESTAMP(3),
    "resolvedById" TEXT,

    CONSTRAINT "DeadLetter_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DailyRollup" (
    "id" TEXT NOT NULL,
    "metric" TEXT NOT NULL,
    "dimension" TEXT NOT NULL DEFAULT '',
    "date" DATE NOT NULL,
    "value" DOUBLE PRECISION,
    "valuePaise" BIGINT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DailyRollup_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SearchSynonym" (
    "id" TEXT NOT NULL,
    "term" TEXT NOT NULL,
    "locale" "Locale" NOT NULL,
    "targetType" TEXT NOT NULL,
    "targetSlug" TEXT NOT NULL,
    "mock" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SearchSynonym_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Setting" (
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "encrypted" BOOLEAN NOT NULL DEFAULT false,
    "keyId" TEXT,
    "isPublic" BOOLEAN NOT NULL DEFAULT false,
    "updatedById" TEXT,
    "mock" BOOLEAN NOT NULL DEFAULT false,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Setting_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "FeatureFlag" (
    "key" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "description" TEXT,
    "updatedById" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FeatureFlag_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "User_username_key" ON "User"("username");

-- CreateIndex
CREATE UNIQUE INDEX "User_mobile_key" ON "User"("mobile");

-- CreateIndex
CREATE UNIQUE INDEX "User_patientId_key" ON "User"("patientId");

-- CreateIndex
CREATE UNIQUE INDEX "User_doctorId_key" ON "User"("doctorId");

-- CreateIndex
CREATE UNIQUE INDEX "User_referrerId_key" ON "User"("referrerId");

-- CreateIndex
CREATE UNIQUE INDEX "Role_key_key" ON "Role"("key");

-- CreateIndex
CREATE UNIQUE INDEX "Permission_key_key" ON "Permission"("key");

-- CreateIndex
CREATE INDEX "UserRole_roleId_idx" ON "UserRole"("roleId");

-- CreateIndex
CREATE INDEX "UserRole_grantedById_idx" ON "UserRole"("grantedById");

-- CreateIndex
CREATE INDEX "RolePermission_permissionId_idx" ON "RolePermission"("permissionId");

-- CreateIndex
CREATE UNIQUE INDEX "Session_refreshTokenHash_key" ON "Session"("refreshTokenHash");

-- CreateIndex
CREATE UNIQUE INDEX "Session_rotatedFromId_key" ON "Session"("rotatedFromId");

-- CreateIndex
CREATE INDEX "Session_userId_revokedAt_idx" ON "Session"("userId", "revokedAt");

-- CreateIndex
CREATE INDEX "Session_expiresAt_idx" ON "Session"("expiresAt");

-- CreateIndex
CREATE INDEX "Session_familyId_idx" ON "Session"("familyId");

-- CreateIndex
CREATE INDEX "LoginAttempt_identifier_createdAt_idx" ON "LoginAttempt"("identifier", "createdAt");

-- CreateIndex
CREATE INDEX "LoginAttempt_userId_idx" ON "LoginAttempt"("userId");

-- CreateIndex
CREATE INDEX "LoginAttempt_ip_createdAt_idx" ON "LoginAttempt"("ip", "createdAt");

-- CreateIndex
CREATE INDEX "PatientOtp_mobile_createdAt_idx" ON "PatientOtp"("mobile", "createdAt");

-- CreateIndex
CREATE INDEX "PatientOtp_expiresAt_idx" ON "PatientOtp"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "AuthExchangeCode_codeHash_key" ON "AuthExchangeCode"("codeHash");

-- CreateIndex
CREATE INDEX "AuthExchangeCode_userId_idx" ON "AuthExchangeCode"("userId");

-- CreateIndex
CREATE INDEX "AuthExchangeCode_sourceSessionId_idx" ON "AuthExchangeCode"("sourceSessionId");

-- CreateIndex
CREATE INDEX "FileObject_ownerUserId_idx" ON "FileObject"("ownerUserId");

-- CreateIndex
CREATE INDEX "FileObject_purpose_createdAt_idx" ON "FileObject"("purpose", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "FileObject_bucket_key_key" ON "FileObject"("bucket", "key");

-- CreateIndex
CREATE INDEX "IdempotencyRecord_expiresAt_idx" ON "IdempotencyRecord"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "IdempotencyRecord_key_route_actorKey_key" ON "IdempotencyRecord"("key", "route", "actorKey");

-- CreateIndex
CREATE UNIQUE INDEX "Patient_uhid_key" ON "Patient"("uhid");

-- CreateIndex
CREATE INDEX "Patient_mobile_idx" ON "Patient"("mobile");

-- CreateIndex
CREATE INDEX "Patient_mobile_name_dob_idx" ON "Patient"("mobile", "name", "dob");

-- CreateIndex
CREATE INDEX "Patient_mergedIntoId_idx" ON "Patient"("mergedIntoId");

-- CreateIndex
CREATE INDEX "Patient_name_trgm_idx" ON "Patient" USING GIN ("name" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "PatientSchemeCard_patientId_idx" ON "PatientSchemeCard"("patientId");

-- CreateIndex
CREATE INDEX "PatientSchemeCard_schemeId_idx" ON "PatientSchemeCard"("schemeId");

-- CreateIndex
CREATE INDEX "PatientSchemeCard_insurerId_idx" ON "PatientSchemeCard"("insurerId");

-- CreateIndex
CREATE INDEX "FamilyLink_memberPatientId_idx" ON "FamilyLink"("memberPatientId");

-- CreateIndex
CREATE UNIQUE INDEX "FamilyLink_ownerPatientId_memberPatientId_key" ON "FamilyLink"("ownerPatientId", "memberPatientId");

-- CreateIndex
CREATE UNIQUE INDEX "Consent_patientId_purpose_active_key" ON "Consent"("patientId", "purpose", "active");

-- CreateIndex
CREATE UNIQUE INDEX "DataRequest_refCode_key" ON "DataRequest"("refCode");

-- CreateIndex
CREATE INDEX "DataRequest_patientId_idx" ON "DataRequest"("patientId");

-- CreateIndex
CREATE INDEX "DataRequest_status_dueAt_idx" ON "DataRequest"("status", "dueAt");

-- CreateIndex
CREATE INDEX "DataRequest_resolvedById_idx" ON "DataRequest"("resolvedById");

-- CreateIndex
CREATE UNIQUE INDEX "MediaAsset_fileId_key" ON "MediaAsset"("fileId");

-- CreateIndex
CREATE UNIQUE INDEX "Department_slug_key" ON "Department"("slug");

-- CreateIndex
CREATE INDEX "Department_status_sortOrder_idx" ON "Department"("status", "sortOrder");

-- CreateIndex
CREATE INDEX "Department_heroMediaId_idx" ON "Department"("heroMediaId");

-- CreateIndex
CREATE INDEX "Department_hodDoctorId_idx" ON "Department"("hodDoctorId");

-- CreateIndex
CREATE INDEX "Department_nameEn_trgm_idx" ON "Department" USING GIN ("nameEn" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "Department_nameTe_trgm_idx" ON "Department" USING GIN ("nameTe" gin_trgm_ops);

-- CreateIndex
CREATE UNIQUE INDEX "Doctor_slug_key" ON "Doctor"("slug");

-- CreateIndex
CREATE INDEX "Doctor_status_sortOrder_idx" ON "Doctor"("status", "sortOrder");

-- CreateIndex
CREATE INDEX "Doctor_photoMediaId_idx" ON "Doctor"("photoMediaId");

-- CreateIndex
CREATE INDEX "Doctor_nameEn_trgm_idx" ON "Doctor" USING GIN ("nameEn" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "Doctor_nameTe_trgm_idx" ON "Doctor" USING GIN ("nameTe" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "DoctorDepartment_departmentId_idx" ON "DoctorDepartment"("departmentId");

-- CreateIndex
CREATE UNIQUE INDEX "DoctorDepartment_doctorId_isPrimary_key" ON "DoctorDepartment"("doctorId", "isPrimary");

-- CreateIndex
CREATE INDEX "DoctorSchedule_doctorId_weekday_idx" ON "DoctorSchedule"("doctorId", "weekday");

-- CreateIndex
CREATE INDEX "DoctorSchedule_departmentId_weekday_idx" ON "DoctorSchedule"("departmentId", "weekday");

-- CreateIndex
CREATE INDEX "DoctorLeave_doctorId_startsAt_idx" ON "DoctorLeave"("doctorId", "startsAt");

-- CreateIndex
CREATE INDEX "DoctorLeave_createdById_idx" ON "DoctorLeave"("createdById");

-- CreateIndex
CREATE UNIQUE INDEX "Holiday_date_key" ON "Holiday"("date");

-- CreateIndex
CREATE UNIQUE INDEX "ServiceCategory_slug_key" ON "ServiceCategory"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "Service_slug_key" ON "Service"("slug");

-- CreateIndex
CREATE INDEX "Service_categoryId_sortOrder_idx" ON "Service"("categoryId", "sortOrder");

-- CreateIndex
CREATE INDEX "Service_departmentId_idx" ON "Service"("departmentId");

-- CreateIndex
CREATE INDEX "Service_heroMediaId_idx" ON "Service"("heroMediaId");

-- CreateIndex
CREATE INDEX "Service_status_idx" ON "Service"("status");

-- CreateIndex
CREATE INDEX "Service_nameEn_trgm_idx" ON "Service" USING GIN ("nameEn" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "Service_nameTe_trgm_idx" ON "Service" USING GIN ("nameTe" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "ServiceDoctor_doctorId_idx" ON "ServiceDoctor"("doctorId");

-- CreateIndex
CREATE INDEX "ServiceLabTest_labTestId_idx" ON "ServiceLabTest"("labTestId");

-- CreateIndex
CREATE UNIQUE INDEX "Package_slug_key" ON "Package"("slug");

-- CreateIndex
CREATE INDEX "Package_purposeKey_sortOrder_idx" ON "Package"("purposeKey", "sortOrder");

-- CreateIndex
CREATE INDEX "Package_heroMediaId_idx" ON "Package"("heroMediaId");

-- CreateIndex
CREATE INDEX "Package_status_idx" ON "Package"("status");

-- CreateIndex
CREATE INDEX "PackageItem_packageId_sortOrder_idx" ON "PackageItem"("packageId", "sortOrder");

-- CreateIndex
CREATE INDEX "PackageItem_labTestId_idx" ON "PackageItem"("labTestId");

-- CreateIndex
CREATE INDEX "PackageDepartment_departmentId_idx" ON "PackageDepartment"("departmentId");

-- CreateIndex
CREATE UNIQUE INDEX "LabCategory_slug_key" ON "LabCategory"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "LabTest_code_key" ON "LabTest"("code");

-- CreateIndex
CREATE UNIQUE INDEX "LabTest_slug_key" ON "LabTest"("slug");

-- CreateIndex
CREATE INDEX "LabTest_categoryId_idx" ON "LabTest"("categoryId");

-- CreateIndex
CREATE INDEX "LabTest_status_idx" ON "LabTest"("status");

-- CreateIndex
CREATE INDEX "LabTest_nameEn_trgm_idx" ON "LabTest" USING GIN ("nameEn" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "LabTest_nameTe_trgm_idx" ON "LabTest" USING GIN ("nameTe" gin_trgm_ops);

-- CreateIndex
CREATE UNIQUE INDEX "Scheme_slug_key" ON "Scheme"("slug");

-- CreateIndex
CREATE INDEX "Scheme_logoMediaId_idx" ON "Scheme"("logoMediaId");

-- CreateIndex
CREATE INDEX "Scheme_status_sortOrder_idx" ON "Scheme"("status", "sortOrder");

-- CreateIndex
CREATE UNIQUE INDEX "Insurer_slug_key" ON "Insurer"("slug");

-- CreateIndex
CREATE INDEX "Insurer_logoMediaId_idx" ON "Insurer"("logoMediaId");

-- CreateIndex
CREATE INDEX "Faq_scope_groupKey_sortOrder_idx" ON "Faq"("scope", "groupKey", "sortOrder");

-- CreateIndex
CREATE INDEX "Faq_departmentId_idx" ON "Faq"("departmentId");

-- CreateIndex
CREATE INDEX "Faq_doctorId_idx" ON "Faq"("doctorId");

-- CreateIndex
CREATE INDEX "Faq_serviceId_idx" ON "Faq"("serviceId");

-- CreateIndex
CREATE INDEX "Faq_questionEn_trgm_idx" ON "Faq" USING GIN ("questionEn" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "Faq_questionTe_trgm_idx" ON "Faq" USING GIN ("questionTe" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "Banner_placement_status_sortOrder_idx" ON "Banner"("placement", "status", "sortOrder");

-- CreateIndex
CREATE INDEX "Banner_mediaId_idx" ON "Banner"("mediaId");

-- CreateIndex
CREATE UNIQUE INDEX "PopupRule_key_key" ON "PopupRule"("key");

-- CreateIndex
CREATE INDEX "GalleryItem_mediaId_idx" ON "GalleryItem"("mediaId");

-- CreateIndex
CREATE INDEX "GalleryItem_site_category_sortOrder_idx" ON "GalleryItem"("site", "category", "sortOrder");

-- CreateIndex
CREATE UNIQUE INDEX "Camp_slug_key" ON "Camp"("slug");

-- CreateIndex
CREATE INDEX "Camp_startsAt_idx" ON "Camp"("startsAt");

-- CreateIndex
CREATE INDEX "Camp_mediaId_idx" ON "Camp"("mediaId");

-- CreateIndex
CREATE INDEX "CampRegistration_patientId_idx" ON "CampRegistration"("patientId");

-- CreateIndex
CREATE UNIQUE INDEX "CampRegistration_campId_mobile_key" ON "CampRegistration"("campId", "mobile");

-- CreateIndex
CREATE UNIQUE INDEX "Job_slug_key" ON "Job"("slug");

-- CreateIndex
CREATE INDEX "Job_status_closesAt_idx" ON "Job"("status", "closesAt");

-- CreateIndex
CREATE INDEX "JobApplication_jobId_status_idx" ON "JobApplication"("jobId", "status");

-- CreateIndex
CREATE INDEX "JobApplication_resumeFileId_idx" ON "JobApplication"("resumeFileId");

-- CreateIndex
CREATE UNIQUE INDEX "JobApplication_jobId_mobile_key" ON "JobApplication"("jobId", "mobile");

-- CreateIndex
CREATE UNIQUE INDEX "CallbackRequest_refCode_key" ON "CallbackRequest"("refCode");

-- CreateIndex
CREATE INDEX "CallbackRequest_status_createdAt_idx" ON "CallbackRequest"("status", "createdAt");

-- CreateIndex
CREATE INDEX "CallbackRequest_serviceId_idx" ON "CallbackRequest"("serviceId");

-- CreateIndex
CREATE INDEX "CallbackRequest_handledById_idx" ON "CallbackRequest"("handledById");

-- CreateIndex
CREATE INDEX "Testimonial_departmentId_idx" ON "Testimonial"("departmentId");

-- CreateIndex
CREATE INDEX "Testimonial_mediaId_idx" ON "Testimonial"("mediaId");

-- CreateIndex
CREATE UNIQUE INDEX "Accreditation_key_key" ON "Accreditation"("key");

-- CreateIndex
CREATE INDEX "Accreditation_logoMediaId_idx" ON "Accreditation"("logoMediaId");

-- CreateIndex
CREATE INDEX "Accreditation_site_confirmed_sortOrder_idx" ON "Accreditation"("site", "confirmed", "sortOrder");

-- CreateIndex
CREATE UNIQUE INDEX "Page_key_key" ON "Page"("key");

-- CreateIndex
CREATE UNIQUE INDEX "ContentBlock_key_key" ON "ContentBlock"("key");

-- CreateIndex
CREATE INDEX "ContentBlock_pageId_sortOrder_idx" ON "ContentBlock"("pageId", "sortOrder");

-- CreateIndex
CREATE UNIQUE INDEX "ContentVersion_previewToken_key" ON "ContentVersion"("previewToken");

-- CreateIndex
CREATE INDEX "ContentVersion_entityType_entityId_status_idx" ON "ContentVersion"("entityType", "entityId", "status");

-- CreateIndex
CREATE INDEX "ContentVersion_createdById_idx" ON "ContentVersion"("createdById");

-- CreateIndex
CREATE INDEX "ContentVersion_publishedById_idx" ON "ContentVersion"("publishedById");

-- CreateIndex
CREATE UNIQUE INDEX "ContentVersion_entityType_entityId_version_key" ON "ContentVersion"("entityType", "entityId", "version");

-- CreateIndex
CREATE UNIQUE INDEX "Appointment_referenceCode_key" ON "Appointment"("referenceCode");

-- CreateIndex
CREATE UNIQUE INDEX "Appointment_rescheduledFromId_key" ON "Appointment"("rescheduledFromId");

-- CreateIndex
CREATE INDEX "Appointment_createdById_idx" ON "Appointment"("createdById");

-- CreateIndex
CREATE INDEX "Appointment_patientId_slotStart_idx" ON "Appointment"("patientId", "slotStart");

-- CreateIndex
CREATE INDEX "Appointment_departmentId_slotStart_idx" ON "Appointment"("departmentId", "slotStart");

-- CreateIndex
CREATE INDEX "Appointment_status_slotStart_idx" ON "Appointment"("status", "slotStart");

-- CreateIndex
CREATE UNIQUE INDEX "Appointment_doctorId_slotStart_activeSlot_key" ON "Appointment"("doctorId", "slotStart", "activeSlot");

-- CreateIndex
CREATE INDEX "Waitlist_patientId_idx" ON "Waitlist"("patientId");

-- CreateIndex
CREATE INDEX "Waitlist_departmentId_preferredDate_idx" ON "Waitlist"("departmentId", "preferredDate");

-- CreateIndex
CREATE INDEX "Waitlist_doctorId_idx" ON "Waitlist"("doctorId");

-- CreateIndex
CREATE UNIQUE INDEX "QueueToken_appointmentId_key" ON "QueueToken"("appointmentId");

-- CreateIndex
CREATE INDEX "QueueToken_departmentId_serviceDate_status_idx" ON "QueueToken"("departmentId", "serviceDate", "status");

-- CreateIndex
CREATE INDEX "QueueToken_patientId_idx" ON "QueueToken"("patientId");

-- CreateIndex
CREATE INDEX "QueueToken_doctorId_serviceDate_idx" ON "QueueToken"("doctorId", "serviceDate");

-- CreateIndex
CREATE INDEX "QueueToken_visitId_idx" ON "QueueToken"("visitId");

-- CreateIndex
CREATE UNIQUE INDEX "QueueToken_departmentId_serviceDate_number_key" ON "QueueToken"("departmentId", "serviceDate", "number");

-- CreateIndex
CREATE UNIQUE INDEX "QueueStat_departmentId_serviceDate_key" ON "QueueStat"("departmentId", "serviceDate");

-- CreateIndex
CREATE UNIQUE INDEX "Visit_appointmentId_key" ON "Visit"("appointmentId");

-- CreateIndex
CREATE INDEX "Visit_patientId_startedAt_idx" ON "Visit"("patientId", "startedAt");

-- CreateIndex
CREATE INDEX "Visit_departmentId_startedAt_idx" ON "Visit"("departmentId", "startedAt");

-- CreateIndex
CREATE INDEX "Visit_doctorId_startedAt_idx" ON "Visit"("doctorId", "startedAt");

-- CreateIndex
CREATE INDEX "ConsultationNote_visitId_idx" ON "ConsultationNote"("visitId");

-- CreateIndex
CREATE INDEX "ConsultationNote_authorUserId_idx" ON "ConsultationNote"("authorUserId");

-- CreateIndex
CREATE INDEX "Order_visitId_idx" ON "Order"("visitId");

-- CreateIndex
CREATE INDEX "Order_patientId_createdAt_idx" ON "Order"("patientId", "createdAt");

-- CreateIndex
CREATE INDEX "Order_orderedById_idx" ON "Order"("orderedById");

-- CreateIndex
CREATE INDEX "Prescription_visitId_idx" ON "Prescription"("visitId");

-- CreateIndex
CREATE INDEX "Prescription_patientId_createdAt_idx" ON "Prescription"("patientId", "createdAt");

-- CreateIndex
CREATE INDEX "Prescription_doctorId_idx" ON "Prescription"("doctorId");

-- CreateIndex
CREATE INDEX "Prescription_uploadFileId_idx" ON "Prescription"("uploadFileId");

-- CreateIndex
CREATE INDEX "PrescriptionItem_prescriptionId_idx" ON "PrescriptionItem"("prescriptionId");

-- CreateIndex
CREATE INDEX "PrescriptionItem_medicineId_idx" ON "PrescriptionItem"("medicineId");

-- CreateIndex
CREATE INDEX "FollowUp_visitId_idx" ON "FollowUp"("visitId");

-- CreateIndex
CREATE INDEX "FollowUp_patientId_dueDate_idx" ON "FollowUp"("patientId", "dueDate");

-- CreateIndex
CREATE UNIQUE INDEX "LabOrder_orderNo_key" ON "LabOrder"("orderNo");

-- CreateIndex
CREATE UNIQUE INDEX "LabOrder_clinicalOrderId_key" ON "LabOrder"("clinicalOrderId");

-- CreateIndex
CREATE INDEX "LabOrder_patientId_createdAt_idx" ON "LabOrder"("patientId", "createdAt");

-- CreateIndex
CREATE INDEX "LabOrder_status_createdAt_idx" ON "LabOrder"("status", "createdAt");

-- CreateIndex
CREATE INDEX "LabOrder_storeOrderId_idx" ON "LabOrder"("storeOrderId");

-- CreateIndex
CREATE INDEX "LabOrder_rxFileId_idx" ON "LabOrder"("rxFileId");

-- CreateIndex
CREATE INDEX "LabOrder_slotStart_idx" ON "LabOrder"("slotStart");

-- CreateIndex
CREATE INDEX "LabOrderItem_labOrderId_idx" ON "LabOrderItem"("labOrderId");

-- CreateIndex
CREATE INDEX "LabOrderItem_labTestId_idx" ON "LabOrderItem"("labTestId");

-- CreateIndex
CREATE INDEX "LabOrderItem_packageId_idx" ON "LabOrderItem"("packageId");

-- CreateIndex
CREATE UNIQUE INDEX "Sample_barcode_key" ON "Sample"("barcode");

-- CreateIndex
CREATE INDEX "Sample_labOrderId_idx" ON "Sample"("labOrderId");

-- CreateIndex
CREATE INDEX "Sample_collectedById_idx" ON "Sample"("collectedById");

-- CreateIndex
CREATE INDEX "LabResult_labOrderItemId_idx" ON "LabResult"("labOrderItemId");

-- CreateIndex
CREATE INDEX "LabResult_enteredById_idx" ON "LabResult"("enteredById");

-- CreateIndex
CREATE INDEX "LabResult_verifiedById_idx" ON "LabResult"("verifiedById");

-- CreateIndex
CREATE INDEX "LabReport_fileId_idx" ON "LabReport"("fileId");

-- CreateIndex
CREATE INDEX "LabReport_verifiedById_idx" ON "LabReport"("verifiedById");

-- CreateIndex
CREATE INDEX "LabReport_releasedById_idx" ON "LabReport"("releasedById");

-- CreateIndex
CREATE UNIQUE INDEX "LabReport_labOrderId_version_key" ON "LabReport"("labOrderId", "version");

-- CreateIndex
CREATE UNIQUE INDEX "LabConsumable_code_key" ON "LabConsumable"("code");

-- CreateIndex
CREATE INDEX "LabConsumableMovement_consumableId_createdAt_idx" ON "LabConsumableMovement"("consumableId", "createdAt");

-- CreateIndex
CREATE INDEX "LabConsumableMovement_actorUserId_idx" ON "LabConsumableMovement"("actorUserId");

-- CreateIndex
CREATE UNIQUE INDEX "Medicine_sku_key" ON "Medicine"("sku");

-- CreateIndex
CREATE UNIQUE INDEX "Medicine_slug_key" ON "Medicine"("slug");

-- CreateIndex
CREATE INDEX "Medicine_genericName_idx" ON "Medicine"("genericName");

-- CreateIndex
CREATE INDEX "Medicine_status_idx" ON "Medicine"("status");

-- CreateIndex
CREATE INDEX "Medicine_brandName_trgm_idx" ON "Medicine" USING GIN ("brandName" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "Medicine_genericName_trgm_idx" ON "Medicine" USING GIN ("genericName" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "StockBatch_expiryDate_idx" ON "StockBatch"("expiryDate");

-- CreateIndex
CREATE UNIQUE INDEX "StockBatch_medicineId_batchNo_key" ON "StockBatch"("medicineId", "batchNo");

-- CreateIndex
CREATE INDEX "StockMovement_medicineId_createdAt_idx" ON "StockMovement"("medicineId", "createdAt");

-- CreateIndex
CREATE INDEX "StockMovement_batchId_idx" ON "StockMovement"("batchId");

-- CreateIndex
CREATE INDEX "StockMovement_refType_refId_idx" ON "StockMovement"("refType", "refId");

-- CreateIndex
CREATE INDEX "StockMovement_actorUserId_idx" ON "StockMovement"("actorUserId");

-- CreateIndex
CREATE UNIQUE INDEX "PharmacyOrder_orderNo_key" ON "PharmacyOrder"("orderNo");

-- CreateIndex
CREATE UNIQUE INDEX "PharmacyOrder_clinicalOrderId_key" ON "PharmacyOrder"("clinicalOrderId");

-- CreateIndex
CREATE UNIQUE INDEX "PharmacyOrder_pickupCode_key" ON "PharmacyOrder"("pickupCode");

-- CreateIndex
CREATE INDEX "PharmacyOrder_patientId_createdAt_idx" ON "PharmacyOrder"("patientId", "createdAt");

-- CreateIndex
CREATE INDEX "PharmacyOrder_status_createdAt_idx" ON "PharmacyOrder"("status", "createdAt");

-- CreateIndex
CREATE INDEX "PharmacyOrder_prescriptionId_idx" ON "PharmacyOrder"("prescriptionId");

-- CreateIndex
CREATE INDEX "PharmacyOrder_rxFileId_idx" ON "PharmacyOrder"("rxFileId");

-- CreateIndex
CREATE INDEX "PharmacyOrder_storeOrderId_idx" ON "PharmacyOrder"("storeOrderId");

-- CreateIndex
CREATE INDEX "PharmacyOrder_verifiedById_idx" ON "PharmacyOrder"("verifiedById");

-- CreateIndex
CREATE INDEX "PharmacyOrderItem_orderId_idx" ON "PharmacyOrderItem"("orderId");

-- CreateIndex
CREATE INDEX "PharmacyOrderItem_medicineId_idx" ON "PharmacyOrderItem"("medicineId");

-- CreateIndex
CREATE INDEX "PharmacyOrderItem_substitutedFromMedicineId_idx" ON "PharmacyOrderItem"("substitutedFromMedicineId");

-- CreateIndex
CREATE INDEX "Substitution_substituteMedicineId_idx" ON "Substitution"("substituteMedicineId");

-- CreateIndex
CREATE INDEX "Substitution_approvedById_idx" ON "Substitution"("approvedById");

-- CreateIndex
CREATE UNIQUE INDEX "Substitution_medicineId_substituteMedicineId_key" ON "Substitution"("medicineId", "substituteMedicineId");

-- CreateIndex
CREATE UNIQUE INDEX "Bill_billNo_key" ON "Bill"("billNo");

-- CreateIndex
CREATE INDEX "Bill_patientId_createdAt_idx" ON "Bill"("patientId", "createdAt");

-- CreateIndex
CREATE INDEX "Bill_status_createdAt_idx" ON "Bill"("status", "createdAt");

-- CreateIndex
CREATE INDEX "Bill_visitId_idx" ON "Bill"("visitId");

-- CreateIndex
CREATE INDEX "Bill_storeOrderId_idx" ON "Bill"("storeOrderId");

-- CreateIndex
CREATE INDEX "BillLine_billId_idx" ON "BillLine"("billId");

-- CreateIndex
CREATE INDEX "BillLine_refType_refId_idx" ON "BillLine"("refType", "refId");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentIntent_providerRef_key" ON "PaymentIntent"("providerRef");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentIntent_idempotencyKey_key" ON "PaymentIntent"("idempotencyKey");

-- CreateIndex
CREATE INDEX "PaymentIntent_billId_idx" ON "PaymentIntent"("billId");

-- CreateIndex
CREATE INDEX "PaymentIntent_storeOrderId_idx" ON "PaymentIntent"("storeOrderId");

-- CreateIndex
CREATE INDEX "PaymentIntent_status_createdAt_idx" ON "PaymentIntent"("status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Payment_intentId_key" ON "Payment"("intentId");

-- CreateIndex
CREATE INDEX "Payment_billId_idx" ON "Payment"("billId");

-- CreateIndex
CREATE INDEX "Payment_createdAt_idx" ON "Payment"("createdAt");

-- CreateIndex
CREATE INDEX "Payment_receivedById_idx" ON "Payment"("receivedById");

-- CreateIndex
CREATE INDEX "WebhookEvent_receivedAt_idx" ON "WebhookEvent"("receivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "WebhookEvent_provider_providerEventId_key" ON "WebhookEvent"("provider", "providerEventId");

-- CreateIndex
CREATE UNIQUE INDEX "Refund_providerRef_key" ON "Refund"("providerRef");

-- CreateIndex
CREATE INDEX "Refund_paymentId_idx" ON "Refund"("paymentId");

-- CreateIndex
CREATE INDEX "Refund_createdById_idx" ON "Refund"("createdById");

-- CreateIndex
CREATE UNIQUE INDEX "Receipt_receiptNo_key" ON "Receipt"("receiptNo");

-- CreateIndex
CREATE UNIQUE INDEX "Receipt_paymentId_key" ON "Receipt"("paymentId");

-- CreateIndex
CREATE INDEX "Receipt_billId_idx" ON "Receipt"("billId");

-- CreateIndex
CREATE INDEX "Receipt_fileId_idx" ON "Receipt"("fileId");

-- CreateIndex
CREATE INDEX "SchemeClaim_billId_idx" ON "SchemeClaim"("billId");

-- CreateIndex
CREATE INDEX "SchemeClaim_patientId_idx" ON "SchemeClaim"("patientId");

-- CreateIndex
CREATE INDEX "SchemeClaim_status_updatedAt_idx" ON "SchemeClaim"("status", "updatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "SchemeClaim_schemeId_claimNo_key" ON "SchemeClaim"("schemeId", "claimNo");

-- CreateIndex
CREATE UNIQUE INDEX "SchemeClaim_insurerId_claimNo_key" ON "SchemeClaim"("insurerId", "claimNo");

-- CreateIndex
CREATE INDEX "DailyCashClose_closedById_idx" ON "DailyCashClose"("closedById");

-- CreateIndex
CREATE UNIQUE INDEX "DailyCashClose_date_counter_key" ON "DailyCashClose"("date", "counter");

-- CreateIndex
CREATE INDEX "Cart_rxFileId_idx" ON "Cart"("rxFileId");

-- CreateIndex
CREATE UNIQUE INDEX "Cart_userId_kind_isActive_key" ON "Cart"("userId", "kind", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "Cart_sessionKey_kind_isActive_key" ON "Cart"("sessionKey", "kind", "isActive");

-- CreateIndex
CREATE INDEX "CartItem_cartId_idx" ON "CartItem"("cartId");

-- CreateIndex
CREATE INDEX "CartItem_labTestId_idx" ON "CartItem"("labTestId");

-- CreateIndex
CREATE INDEX "CartItem_packageId_idx" ON "CartItem"("packageId");

-- CreateIndex
CREATE INDEX "CartItem_medicineId_idx" ON "CartItem"("medicineId");

-- CreateIndex
CREATE INDEX "CartItem_forPatientId_idx" ON "CartItem"("forPatientId");

-- CreateIndex
CREATE UNIQUE INDEX "StoreOrder_orderNo_key" ON "StoreOrder"("orderNo");

-- CreateIndex
CREATE UNIQUE INDEX "StoreOrder_cartId_key" ON "StoreOrder"("cartId");

-- CreateIndex
CREATE INDEX "StoreOrder_patientId_createdAt_idx" ON "StoreOrder"("patientId", "createdAt");

-- CreateIndex
CREATE INDEX "StoreOrder_status_createdAt_idx" ON "StoreOrder"("status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Vehicle_regNo_key" ON "Vehicle"("regNo");

-- CreateIndex
CREATE UNIQUE INDEX "Driver_mobile_key" ON "Driver"("mobile");

-- CreateIndex
CREATE UNIQUE INDEX "AmbulanceRequest_refCode_key" ON "AmbulanceRequest"("refCode");

-- CreateIndex
CREATE INDEX "AmbulanceRequest_status_createdAt_idx" ON "AmbulanceRequest"("status", "createdAt");

-- CreateIndex
CREATE INDEX "AmbulanceRequest_patientId_idx" ON "AmbulanceRequest"("patientId");

-- CreateIndex
CREATE INDEX "AmbulanceRequest_vehicleId_idx" ON "AmbulanceRequest"("vehicleId");

-- CreateIndex
CREATE INDEX "AmbulanceRequest_driverId_idx" ON "AmbulanceRequest"("driverId");

-- CreateIndex
CREATE UNIQUE INDEX "Referrer_mobile_key" ON "Referrer"("mobile");

-- CreateIndex
CREATE INDEX "Referrer_town_idx" ON "Referrer"("town");

-- CreateIndex
CREATE UNIQUE INDEX "Referral_refCode_key" ON "Referral"("refCode");

-- CreateIndex
CREATE INDEX "Referral_referrerId_createdAt_idx" ON "Referral"("referrerId", "createdAt");

-- CreateIndex
CREATE INDEX "Referral_patientId_idx" ON "Referral"("patientId");

-- CreateIndex
CREATE INDEX "Referral_departmentId_idx" ON "Referral"("departmentId");

-- CreateIndex
CREATE INDEX "Referral_status_idx" ON "Referral"("status");

-- CreateIndex
CREATE INDEX "Feedback_departmentId_createdAt_idx" ON "Feedback"("departmentId", "createdAt");

-- CreateIndex
CREATE INDEX "Feedback_patientId_idx" ON "Feedback"("patientId");

-- CreateIndex
CREATE INDEX "Feedback_rating_createdAt_idx" ON "Feedback"("rating", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Complaint_refCode_key" ON "Complaint"("refCode");

-- CreateIndex
CREATE UNIQUE INDEX "Complaint_feedbackId_key" ON "Complaint"("feedbackId");

-- CreateIndex
CREATE INDEX "Complaint_status_slaDueAt_idx" ON "Complaint"("status", "slaDueAt");

-- CreateIndex
CREATE INDEX "Complaint_departmentId_idx" ON "Complaint"("departmentId");

-- CreateIndex
CREATE INDEX "Complaint_assignedToId_idx" ON "Complaint"("assignedToId");

-- CreateIndex
CREATE UNIQUE INDEX "CollegeDepartment_slug_key" ON "CollegeDepartment"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "CollegeDepartment_hodFacultyId_key" ON "CollegeDepartment"("hodFacultyId");

-- CreateIndex
CREATE INDEX "CollegeDepartment_heroMediaId_idx" ON "CollegeDepartment"("heroMediaId");

-- CreateIndex
CREATE UNIQUE INDEX "Faculty_slug_key" ON "Faculty"("slug");

-- CreateIndex
CREATE INDEX "Faculty_departmentId_sortOrder_idx" ON "Faculty"("departmentId", "sortOrder");

-- CreateIndex
CREATE INDEX "Faculty_photoMediaId_idx" ON "Faculty"("photoMediaId");

-- CreateIndex
CREATE UNIQUE INDEX "Course_slug_key" ON "Course"("slug");

-- CreateIndex
CREATE INDEX "Course_level_sortOrder_idx" ON "Course"("level", "sortOrder");

-- CreateIndex
CREATE INDEX "Course_heroMediaId_idx" ON "Course"("heroMediaId");

-- CreateIndex
CREATE UNIQUE INDEX "Intake_courseId_academicYear_quota_key" ON "Intake"("courseId", "academicYear", "quota");

-- CreateIndex
CREATE UNIQUE INDEX "Enquiry_refCode_key" ON "Enquiry"("refCode");

-- CreateIndex
CREATE INDEX "Enquiry_courseId_idx" ON "Enquiry"("courseId");

-- CreateIndex
CREATE INDEX "Enquiry_status_createdAt_idx" ON "Enquiry"("status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Application_appNo_key" ON "Application"("appNo");

-- CreateIndex
CREATE INDEX "Application_courseId_status_idx" ON "Application"("courseId", "status");

-- CreateIndex
CREATE INDEX "Application_mobile_idx" ON "Application"("mobile");

-- CreateIndex
CREATE INDEX "ApplicationDocument_fileId_idx" ON "ApplicationDocument"("fileId");

-- CreateIndex
CREATE UNIQUE INDEX "ApplicationDocument_applicationId_docType_key" ON "ApplicationDocument"("applicationId", "docType");

-- CreateIndex
CREATE INDEX "Notice_site_category_publishedAt_idx" ON "Notice"("site", "category", "publishedAt");

-- CreateIndex
CREATE INDEX "Notice_fileId_idx" ON "Notice"("fileId");

-- CreateIndex
CREATE UNIQUE INDEX "Event_slug_key" ON "Event"("slug");

-- CreateIndex
CREATE INDEX "Event_site_startsAt_idx" ON "Event"("site", "startsAt");

-- CreateIndex
CREATE INDEX "Event_mediaId_idx" ON "Event"("mediaId");

-- CreateIndex
CREATE UNIQUE INDEX "EventRegistration_eventId_mobile_key" ON "EventRegistration"("eventId", "mobile");

-- CreateIndex
CREATE INDEX "Alumni_batchYear_idx" ON "Alumni"("batchYear");

-- CreateIndex
CREATE INDEX "Alumni_courseId_idx" ON "Alumni"("courseId");

-- CreateIndex
CREATE UNIQUE INDEX "BloodStock_group_key" ON "BloodStock"("group");

-- CreateIndex
CREATE INDEX "BloodStock_updatedById_idx" ON "BloodStock"("updatedById");

-- CreateIndex
CREATE INDEX "DonorRegistration_group_town_idx" ON "DonorRegistration"("group", "town");

-- CreateIndex
CREATE INDEX "DonorRegistration_mobile_idx" ON "DonorRegistration"("mobile");

-- CreateIndex
CREATE UNIQUE INDEX "BloodRequest_refCode_key" ON "BloodRequest"("refCode");

-- CreateIndex
CREATE INDEX "BloodRequest_status_createdAt_idx" ON "BloodRequest"("status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "NotificationTemplate_key_channel_version_key" ON "NotificationTemplate"("key", "channel", "version");

-- CreateIndex
CREATE UNIQUE INDEX "NotificationTemplate_key_channel_active_key" ON "NotificationTemplate"("key", "channel", "active");

-- CreateIndex
CREATE INDEX "Message_status_scheduledFor_idx" ON "Message"("status", "scheduledFor");

-- CreateIndex
CREATE INDEX "Message_patientId_createdAt_idx" ON "Message"("patientId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Message_sourceEventId_channel_toAddress_key" ON "Message"("sourceEventId", "channel", "toAddress");

-- CreateIndex
CREATE UNIQUE INDEX "NotificationPreference_patientId_channel_key" ON "NotificationPreference"("patientId", "channel");

-- CreateIndex
CREATE UNIQUE INDEX "NotificationPreference_userId_channel_key" ON "NotificationPreference"("userId", "channel");

-- CreateIndex
CREATE INDEX "AuditLog_entity_entityId_idx" ON "AuditLog"("entity", "entityId");

-- CreateIndex
CREATE INDEX "AuditLog_actorUserId_createdAt_idx" ON "AuditLog"("actorUserId", "createdAt");

-- CreateIndex
CREATE INDEX "AuditLog_action_createdAt_idx" ON "AuditLog"("action", "createdAt");

-- CreateIndex
CREATE INDEX "AuditLog_createdAt_idx" ON "AuditLog"("createdAt");

-- CreateIndex
CREATE INDEX "OutboxEvent_publishedAt_createdAt_idx" ON "OutboxEvent"("publishedAt", "createdAt");

-- CreateIndex
CREATE INDEX "OutboxEvent_aggregateType_aggregateId_idx" ON "OutboxEvent"("aggregateType", "aggregateId");

-- CreateIndex
CREATE INDEX "DeadLetter_resolvedAt_failedAt_idx" ON "DeadLetter"("resolvedAt", "failedAt");

-- CreateIndex
CREATE INDEX "DeadLetter_resolvedById_idx" ON "DeadLetter"("resolvedById");

-- CreateIndex
CREATE INDEX "DailyRollup_date_idx" ON "DailyRollup"("date");

-- CreateIndex
CREATE UNIQUE INDEX "DailyRollup_metric_dimension_date_key" ON "DailyRollup"("metric", "dimension", "date");

-- CreateIndex
CREATE INDEX "SearchSynonym_term_trgm_idx" ON "SearchSynonym" USING GIN ("term" gin_trgm_ops);

-- CreateIndex
CREATE UNIQUE INDEX "SearchSynonym_term_targetType_targetSlug_key" ON "SearchSynonym"("term", "targetType", "targetSlug");

-- CreateIndex
CREATE INDEX "Setting_updatedById_idx" ON "Setting"("updatedById");

-- CreateIndex
CREATE INDEX "FeatureFlag_updatedById_idx" ON "FeatureFlag"("updatedById");

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_doctorId_fkey" FOREIGN KEY ("doctorId") REFERENCES "Doctor"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_referrerId_fkey" FOREIGN KEY ("referrerId") REFERENCES "Referrer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserRole" ADD CONSTRAINT "UserRole_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserRole" ADD CONSTRAINT "UserRole_roleId_fkey" FOREIGN KEY ("roleId") REFERENCES "Role"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserRole" ADD CONSTRAINT "UserRole_grantedById_fkey" FOREIGN KEY ("grantedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RolePermission" ADD CONSTRAINT "RolePermission_roleId_fkey" FOREIGN KEY ("roleId") REFERENCES "Role"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RolePermission" ADD CONSTRAINT "RolePermission_permissionId_fkey" FOREIGN KEY ("permissionId") REFERENCES "Permission"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Session" ADD CONSTRAINT "Session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Session" ADD CONSTRAINT "Session_rotatedFromId_fkey" FOREIGN KEY ("rotatedFromId") REFERENCES "Session"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LoginAttempt" ADD CONSTRAINT "LoginAttempt_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TotpSecret" ADD CONSTRAINT "TotpSecret_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuthExchangeCode" ADD CONSTRAINT "AuthExchangeCode_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FileObject" ADD CONSTRAINT "FileObject_ownerUserId_fkey" FOREIGN KEY ("ownerUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Patient" ADD CONSTRAINT "Patient_mergedIntoId_fkey" FOREIGN KEY ("mergedIntoId") REFERENCES "Patient"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PatientSchemeCard" ADD CONSTRAINT "PatientSchemeCard_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PatientSchemeCard" ADD CONSTRAINT "PatientSchemeCard_schemeId_fkey" FOREIGN KEY ("schemeId") REFERENCES "Scheme"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PatientSchemeCard" ADD CONSTRAINT "PatientSchemeCard_insurerId_fkey" FOREIGN KEY ("insurerId") REFERENCES "Insurer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FamilyLink" ADD CONSTRAINT "FamilyLink_ownerPatientId_fkey" FOREIGN KEY ("ownerPatientId") REFERENCES "Patient"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FamilyLink" ADD CONSTRAINT "FamilyLink_memberPatientId_fkey" FOREIGN KEY ("memberPatientId") REFERENCES "Patient"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Consent" ADD CONSTRAINT "Consent_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DataRequest" ADD CONSTRAINT "DataRequest_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DataRequest" ADD CONSTRAINT "DataRequest_resolvedById_fkey" FOREIGN KEY ("resolvedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MediaAsset" ADD CONSTRAINT "MediaAsset_fileId_fkey" FOREIGN KEY ("fileId") REFERENCES "FileObject"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Department" ADD CONSTRAINT "Department_heroMediaId_fkey" FOREIGN KEY ("heroMediaId") REFERENCES "MediaAsset"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Department" ADD CONSTRAINT "Department_hodDoctorId_fkey" FOREIGN KEY ("hodDoctorId") REFERENCES "Doctor"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Doctor" ADD CONSTRAINT "Doctor_photoMediaId_fkey" FOREIGN KEY ("photoMediaId") REFERENCES "MediaAsset"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DoctorDepartment" ADD CONSTRAINT "DoctorDepartment_doctorId_fkey" FOREIGN KEY ("doctorId") REFERENCES "Doctor"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DoctorDepartment" ADD CONSTRAINT "DoctorDepartment_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DoctorSchedule" ADD CONSTRAINT "DoctorSchedule_doctorId_fkey" FOREIGN KEY ("doctorId") REFERENCES "Doctor"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DoctorSchedule" ADD CONSTRAINT "DoctorSchedule_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DoctorLeave" ADD CONSTRAINT "DoctorLeave_doctorId_fkey" FOREIGN KEY ("doctorId") REFERENCES "Doctor"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DoctorLeave" ADD CONSTRAINT "DoctorLeave_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Service" ADD CONSTRAINT "Service_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "ServiceCategory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Service" ADD CONSTRAINT "Service_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Service" ADD CONSTRAINT "Service_heroMediaId_fkey" FOREIGN KEY ("heroMediaId") REFERENCES "MediaAsset"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ServiceDoctor" ADD CONSTRAINT "ServiceDoctor_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "Service"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ServiceDoctor" ADD CONSTRAINT "ServiceDoctor_doctorId_fkey" FOREIGN KEY ("doctorId") REFERENCES "Doctor"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ServiceLabTest" ADD CONSTRAINT "ServiceLabTest_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "Service"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ServiceLabTest" ADD CONSTRAINT "ServiceLabTest_labTestId_fkey" FOREIGN KEY ("labTestId") REFERENCES "LabTest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Package" ADD CONSTRAINT "Package_heroMediaId_fkey" FOREIGN KEY ("heroMediaId") REFERENCES "MediaAsset"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PackageItem" ADD CONSTRAINT "PackageItem_packageId_fkey" FOREIGN KEY ("packageId") REFERENCES "Package"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PackageItem" ADD CONSTRAINT "PackageItem_labTestId_fkey" FOREIGN KEY ("labTestId") REFERENCES "LabTest"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PackageDepartment" ADD CONSTRAINT "PackageDepartment_packageId_fkey" FOREIGN KEY ("packageId") REFERENCES "Package"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PackageDepartment" ADD CONSTRAINT "PackageDepartment_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LabTest" ADD CONSTRAINT "LabTest_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "LabCategory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Scheme" ADD CONSTRAINT "Scheme_logoMediaId_fkey" FOREIGN KEY ("logoMediaId") REFERENCES "MediaAsset"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Insurer" ADD CONSTRAINT "Insurer_logoMediaId_fkey" FOREIGN KEY ("logoMediaId") REFERENCES "MediaAsset"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Faq" ADD CONSTRAINT "Faq_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Faq" ADD CONSTRAINT "Faq_doctorId_fkey" FOREIGN KEY ("doctorId") REFERENCES "Doctor"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Faq" ADD CONSTRAINT "Faq_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "Service"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Banner" ADD CONSTRAINT "Banner_mediaId_fkey" FOREIGN KEY ("mediaId") REFERENCES "MediaAsset"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GalleryItem" ADD CONSTRAINT "GalleryItem_mediaId_fkey" FOREIGN KEY ("mediaId") REFERENCES "MediaAsset"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Camp" ADD CONSTRAINT "Camp_mediaId_fkey" FOREIGN KEY ("mediaId") REFERENCES "MediaAsset"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CampRegistration" ADD CONSTRAINT "CampRegistration_campId_fkey" FOREIGN KEY ("campId") REFERENCES "Camp"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CampRegistration" ADD CONSTRAINT "CampRegistration_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JobApplication" ADD CONSTRAINT "JobApplication_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "Job"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JobApplication" ADD CONSTRAINT "JobApplication_resumeFileId_fkey" FOREIGN KEY ("resumeFileId") REFERENCES "FileObject"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CallbackRequest" ADD CONSTRAINT "CallbackRequest_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "Service"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CallbackRequest" ADD CONSTRAINT "CallbackRequest_handledById_fkey" FOREIGN KEY ("handledById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Testimonial" ADD CONSTRAINT "Testimonial_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Testimonial" ADD CONSTRAINT "Testimonial_mediaId_fkey" FOREIGN KEY ("mediaId") REFERENCES "MediaAsset"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Accreditation" ADD CONSTRAINT "Accreditation_logoMediaId_fkey" FOREIGN KEY ("logoMediaId") REFERENCES "MediaAsset"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContentBlock" ADD CONSTRAINT "ContentBlock_pageId_fkey" FOREIGN KEY ("pageId") REFERENCES "Page"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContentVersion" ADD CONSTRAINT "ContentVersion_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContentVersion" ADD CONSTRAINT "ContentVersion_publishedById_fkey" FOREIGN KEY ("publishedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_doctorId_fkey" FOREIGN KEY ("doctorId") REFERENCES "Doctor"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_rescheduledFromId_fkey" FOREIGN KEY ("rescheduledFromId") REFERENCES "Appointment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Waitlist" ADD CONSTRAINT "Waitlist_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Waitlist" ADD CONSTRAINT "Waitlist_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Waitlist" ADD CONSTRAINT "Waitlist_doctorId_fkey" FOREIGN KEY ("doctorId") REFERENCES "Doctor"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QueueToken" ADD CONSTRAINT "QueueToken_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QueueToken" ADD CONSTRAINT "QueueToken_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QueueToken" ADD CONSTRAINT "QueueToken_appointmentId_fkey" FOREIGN KEY ("appointmentId") REFERENCES "Appointment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QueueToken" ADD CONSTRAINT "QueueToken_doctorId_fkey" FOREIGN KEY ("doctorId") REFERENCES "Doctor"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QueueToken" ADD CONSTRAINT "QueueToken_visitId_fkey" FOREIGN KEY ("visitId") REFERENCES "Visit"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QueueStat" ADD CONSTRAINT "QueueStat_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Visit" ADD CONSTRAINT "Visit_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Visit" ADD CONSTRAINT "Visit_appointmentId_fkey" FOREIGN KEY ("appointmentId") REFERENCES "Appointment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Visit" ADD CONSTRAINT "Visit_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Visit" ADD CONSTRAINT "Visit_doctorId_fkey" FOREIGN KEY ("doctorId") REFERENCES "Doctor"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConsultationNote" ADD CONSTRAINT "ConsultationNote_visitId_fkey" FOREIGN KEY ("visitId") REFERENCES "Visit"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConsultationNote" ADD CONSTRAINT "ConsultationNote_authorUserId_fkey" FOREIGN KEY ("authorUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_visitId_fkey" FOREIGN KEY ("visitId") REFERENCES "Visit"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_orderedById_fkey" FOREIGN KEY ("orderedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Prescription" ADD CONSTRAINT "Prescription_visitId_fkey" FOREIGN KEY ("visitId") REFERENCES "Visit"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Prescription" ADD CONSTRAINT "Prescription_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Prescription" ADD CONSTRAINT "Prescription_doctorId_fkey" FOREIGN KEY ("doctorId") REFERENCES "Doctor"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Prescription" ADD CONSTRAINT "Prescription_uploadFileId_fkey" FOREIGN KEY ("uploadFileId") REFERENCES "FileObject"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PrescriptionItem" ADD CONSTRAINT "PrescriptionItem_prescriptionId_fkey" FOREIGN KEY ("prescriptionId") REFERENCES "Prescription"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PrescriptionItem" ADD CONSTRAINT "PrescriptionItem_medicineId_fkey" FOREIGN KEY ("medicineId") REFERENCES "Medicine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FollowUp" ADD CONSTRAINT "FollowUp_visitId_fkey" FOREIGN KEY ("visitId") REFERENCES "Visit"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FollowUp" ADD CONSTRAINT "FollowUp_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LabOrder" ADD CONSTRAINT "LabOrder_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LabOrder" ADD CONSTRAINT "LabOrder_clinicalOrderId_fkey" FOREIGN KEY ("clinicalOrderId") REFERENCES "Order"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LabOrder" ADD CONSTRAINT "LabOrder_storeOrderId_fkey" FOREIGN KEY ("storeOrderId") REFERENCES "StoreOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LabOrder" ADD CONSTRAINT "LabOrder_rxFileId_fkey" FOREIGN KEY ("rxFileId") REFERENCES "FileObject"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LabOrderItem" ADD CONSTRAINT "LabOrderItem_labOrderId_fkey" FOREIGN KEY ("labOrderId") REFERENCES "LabOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LabOrderItem" ADD CONSTRAINT "LabOrderItem_labTestId_fkey" FOREIGN KEY ("labTestId") REFERENCES "LabTest"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LabOrderItem" ADD CONSTRAINT "LabOrderItem_packageId_fkey" FOREIGN KEY ("packageId") REFERENCES "Package"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Sample" ADD CONSTRAINT "Sample_labOrderId_fkey" FOREIGN KEY ("labOrderId") REFERENCES "LabOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Sample" ADD CONSTRAINT "Sample_collectedById_fkey" FOREIGN KEY ("collectedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LabResult" ADD CONSTRAINT "LabResult_labOrderItemId_fkey" FOREIGN KEY ("labOrderItemId") REFERENCES "LabOrderItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LabResult" ADD CONSTRAINT "LabResult_enteredById_fkey" FOREIGN KEY ("enteredById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LabResult" ADD CONSTRAINT "LabResult_verifiedById_fkey" FOREIGN KEY ("verifiedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LabReport" ADD CONSTRAINT "LabReport_labOrderId_fkey" FOREIGN KEY ("labOrderId") REFERENCES "LabOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LabReport" ADD CONSTRAINT "LabReport_fileId_fkey" FOREIGN KEY ("fileId") REFERENCES "FileObject"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LabReport" ADD CONSTRAINT "LabReport_verifiedById_fkey" FOREIGN KEY ("verifiedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LabReport" ADD CONSTRAINT "LabReport_releasedById_fkey" FOREIGN KEY ("releasedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LabConsumableMovement" ADD CONSTRAINT "LabConsumableMovement_consumableId_fkey" FOREIGN KEY ("consumableId") REFERENCES "LabConsumable"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LabConsumableMovement" ADD CONSTRAINT "LabConsumableMovement_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockBatch" ADD CONSTRAINT "StockBatch_medicineId_fkey" FOREIGN KEY ("medicineId") REFERENCES "Medicine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_medicineId_fkey" FOREIGN KEY ("medicineId") REFERENCES "Medicine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "StockBatch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PharmacyOrder" ADD CONSTRAINT "PharmacyOrder_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PharmacyOrder" ADD CONSTRAINT "PharmacyOrder_clinicalOrderId_fkey" FOREIGN KEY ("clinicalOrderId") REFERENCES "Order"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PharmacyOrder" ADD CONSTRAINT "PharmacyOrder_prescriptionId_fkey" FOREIGN KEY ("prescriptionId") REFERENCES "Prescription"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PharmacyOrder" ADD CONSTRAINT "PharmacyOrder_rxFileId_fkey" FOREIGN KEY ("rxFileId") REFERENCES "FileObject"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PharmacyOrder" ADD CONSTRAINT "PharmacyOrder_storeOrderId_fkey" FOREIGN KEY ("storeOrderId") REFERENCES "StoreOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PharmacyOrder" ADD CONSTRAINT "PharmacyOrder_verifiedById_fkey" FOREIGN KEY ("verifiedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PharmacyOrderItem" ADD CONSTRAINT "PharmacyOrderItem_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "PharmacyOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PharmacyOrderItem" ADD CONSTRAINT "PharmacyOrderItem_medicineId_fkey" FOREIGN KEY ("medicineId") REFERENCES "Medicine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PharmacyOrderItem" ADD CONSTRAINT "PharmacyOrderItem_substitutedFromMedicineId_fkey" FOREIGN KEY ("substitutedFromMedicineId") REFERENCES "Medicine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Substitution" ADD CONSTRAINT "Substitution_medicineId_fkey" FOREIGN KEY ("medicineId") REFERENCES "Medicine"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Substitution" ADD CONSTRAINT "Substitution_substituteMedicineId_fkey" FOREIGN KEY ("substituteMedicineId") REFERENCES "Medicine"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Substitution" ADD CONSTRAINT "Substitution_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Bill" ADD CONSTRAINT "Bill_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Bill" ADD CONSTRAINT "Bill_visitId_fkey" FOREIGN KEY ("visitId") REFERENCES "Visit"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Bill" ADD CONSTRAINT "Bill_storeOrderId_fkey" FOREIGN KEY ("storeOrderId") REFERENCES "StoreOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BillLine" ADD CONSTRAINT "BillLine_billId_fkey" FOREIGN KEY ("billId") REFERENCES "Bill"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentIntent" ADD CONSTRAINT "PaymentIntent_billId_fkey" FOREIGN KEY ("billId") REFERENCES "Bill"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentIntent" ADD CONSTRAINT "PaymentIntent_storeOrderId_fkey" FOREIGN KEY ("storeOrderId") REFERENCES "StoreOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_billId_fkey" FOREIGN KEY ("billId") REFERENCES "Bill"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_intentId_fkey" FOREIGN KEY ("intentId") REFERENCES "PaymentIntent"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_receivedById_fkey" FOREIGN KEY ("receivedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Refund" ADD CONSTRAINT "Refund_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Refund" ADD CONSTRAINT "Refund_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Receipt" ADD CONSTRAINT "Receipt_billId_fkey" FOREIGN KEY ("billId") REFERENCES "Bill"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Receipt" ADD CONSTRAINT "Receipt_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Receipt" ADD CONSTRAINT "Receipt_fileId_fkey" FOREIGN KEY ("fileId") REFERENCES "FileObject"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SchemeClaim" ADD CONSTRAINT "SchemeClaim_billId_fkey" FOREIGN KEY ("billId") REFERENCES "Bill"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SchemeClaim" ADD CONSTRAINT "SchemeClaim_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SchemeClaim" ADD CONSTRAINT "SchemeClaim_schemeId_fkey" FOREIGN KEY ("schemeId") REFERENCES "Scheme"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SchemeClaim" ADD CONSTRAINT "SchemeClaim_insurerId_fkey" FOREIGN KEY ("insurerId") REFERENCES "Insurer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DailyCashClose" ADD CONSTRAINT "DailyCashClose_closedById_fkey" FOREIGN KEY ("closedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Cart" ADD CONSTRAINT "Cart_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Cart" ADD CONSTRAINT "Cart_rxFileId_fkey" FOREIGN KEY ("rxFileId") REFERENCES "FileObject"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CartItem" ADD CONSTRAINT "CartItem_cartId_fkey" FOREIGN KEY ("cartId") REFERENCES "Cart"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CartItem" ADD CONSTRAINT "CartItem_labTestId_fkey" FOREIGN KEY ("labTestId") REFERENCES "LabTest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CartItem" ADD CONSTRAINT "CartItem_packageId_fkey" FOREIGN KEY ("packageId") REFERENCES "Package"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CartItem" ADD CONSTRAINT "CartItem_medicineId_fkey" FOREIGN KEY ("medicineId") REFERENCES "Medicine"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CartItem" ADD CONSTRAINT "CartItem_forPatientId_fkey" FOREIGN KEY ("forPatientId") REFERENCES "Patient"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StoreOrder" ADD CONSTRAINT "StoreOrder_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StoreOrder" ADD CONSTRAINT "StoreOrder_cartId_fkey" FOREIGN KEY ("cartId") REFERENCES "Cart"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AmbulanceRequest" ADD CONSTRAINT "AmbulanceRequest_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AmbulanceRequest" ADD CONSTRAINT "AmbulanceRequest_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AmbulanceRequest" ADD CONSTRAINT "AmbulanceRequest_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "Driver"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Referral" ADD CONSTRAINT "Referral_referrerId_fkey" FOREIGN KEY ("referrerId") REFERENCES "Referrer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Referral" ADD CONSTRAINT "Referral_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Referral" ADD CONSTRAINT "Referral_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Feedback" ADD CONSTRAINT "Feedback_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Feedback" ADD CONSTRAINT "Feedback_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Complaint" ADD CONSTRAINT "Complaint_feedbackId_fkey" FOREIGN KEY ("feedbackId") REFERENCES "Feedback"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Complaint" ADD CONSTRAINT "Complaint_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Complaint" ADD CONSTRAINT "Complaint_assignedToId_fkey" FOREIGN KEY ("assignedToId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CollegeDepartment" ADD CONSTRAINT "CollegeDepartment_heroMediaId_fkey" FOREIGN KEY ("heroMediaId") REFERENCES "MediaAsset"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CollegeDepartment" ADD CONSTRAINT "CollegeDepartment_hodFacultyId_fkey" FOREIGN KEY ("hodFacultyId") REFERENCES "Faculty"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Faculty" ADD CONSTRAINT "Faculty_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "CollegeDepartment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Faculty" ADD CONSTRAINT "Faculty_photoMediaId_fkey" FOREIGN KEY ("photoMediaId") REFERENCES "MediaAsset"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Course" ADD CONSTRAINT "Course_heroMediaId_fkey" FOREIGN KEY ("heroMediaId") REFERENCES "MediaAsset"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Intake" ADD CONSTRAINT "Intake_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Enquiry" ADD CONSTRAINT "Enquiry_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Application" ADD CONSTRAINT "Application_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ApplicationDocument" ADD CONSTRAINT "ApplicationDocument_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "Application"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ApplicationDocument" ADD CONSTRAINT "ApplicationDocument_fileId_fkey" FOREIGN KEY ("fileId") REFERENCES "FileObject"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notice" ADD CONSTRAINT "Notice_fileId_fkey" FOREIGN KEY ("fileId") REFERENCES "FileObject"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Event" ADD CONSTRAINT "Event_mediaId_fkey" FOREIGN KEY ("mediaId") REFERENCES "MediaAsset"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventRegistration" ADD CONSTRAINT "EventRegistration_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Alumni" ADD CONSTRAINT "Alumni_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BloodStock" ADD CONSTRAINT "BloodStock_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Message" ADD CONSTRAINT "Message_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NotificationPreference" ADD CONSTRAINT "NotificationPreference_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NotificationPreference" ADD CONSTRAINT "NotificationPreference_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeadLetter" ADD CONSTRAINT "DeadLetter_resolvedById_fkey" FOREIGN KEY ("resolvedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Setting" ADD CONSTRAINT "Setting_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeatureFlag" ADD CONSTRAINT "FeatureFlag_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- =====================================================
-- 02. MIGRATION-ONLY OBJECTS: 20261103000100_constraints_and_audit_guard
-- =====================================================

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


-- =====================================================
-- 02. MIGRATION-ONLY OBJECTS: 20261108000000_search_and_uhid
-- =====================================================

-- M3: patient UHID sequence and full-text search indexes.

-- UHID = NMH-<year of registration>-<6-digit sequence>. One sequence for all years keeps numbers
-- unique without a lock; 999,999 registrations fit the format (ASSUMPTIONS.md).
CREATE SEQUENCE IF NOT EXISTS "patient_uhid_seq" START 1 MINVALUE 1 MAXVALUE 999999 NO CYCLE;
GRANT USAGE, SELECT ON SEQUENCE "patient_uhid_seq" TO nmh_app_role;

-- Full-text search: 'simple' configuration (no stemming), so Telugu and English words both
-- tokenise on whitespace. Expression indexes; the search query uses the same expressions.
CREATE INDEX "Department_fts_idx" ON "Department" USING GIN (
  to_tsvector('simple', coalesce("nameEn", '') || ' ' || coalesce("nameTe", '') || ' ' || coalesce("summaryEn", '') || ' ' || coalesce("summaryTe", ''))
);
CREATE INDEX "Doctor_fts_idx" ON "Doctor" USING GIN (
  to_tsvector('simple', coalesce("nameEn", '') || ' ' || coalesce("nameTe", '') || ' ' || coalesce("designationEn", '') || ' ' || coalesce("designationTe", '') || ' ' || coalesce("qualificationsEn", ''))
);
CREATE INDEX "Service_fts_idx" ON "Service" USING GIN (
  to_tsvector('simple', coalesce("nameEn", '') || ' ' || coalesce("nameTe", '') || ' ' || coalesce("summaryEn", '') || ' ' || coalesce("summaryTe", ''))
);
CREATE INDEX "LabTest_fts_idx" ON "LabTest" USING GIN (
  to_tsvector('simple', coalesce("nameEn", '') || ' ' || coalesce("nameTe", '') || ' ' || coalesce("code", ''))
);
CREATE INDEX "Faq_fts_idx" ON "Faq" USING GIN (
  to_tsvector('simple', coalesce("questionEn", '') || ' ' || coalesce("questionTe", '') || ' ' || coalesce("answerEn", '') || ' ' || coalesce("answerTe", ''))
);

-- =====================================================
-- 02. MIGRATION-ONLY OBJECTS: 20261104000000_protected_rows_delete_guard
-- =====================================================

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


-- =====================================================
-- 02. MIGRATION-ONLY OBJECTS: 20261104000100_protected_rows_immutable_flags
-- =====================================================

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


-- =====================================================
-- 02. MIGRATION-ONLY OBJECTS: 20261109000000_m4_guards
-- =====================================================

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


-- =====================================================
-- 03. CALLBACK REQUEST MIGRATION GUARDS
-- =====================================================
ALTER TABLE "CallbackRequest" ADD CONSTRAINT "CallbackRequest_mobile_fmt" CHECK ("mobile" ~ '^[6-9][0-9]{9}$');
ALTER TABLE "CallbackRequest" ADD CONSTRAINT "CallbackRequest_handled_pair_chk" CHECK (("handledAt" IS NULL) = ("handledById" IS NULL));
CREATE TRIGGER "CallbackRequest_no_hard_delete" BEFORE DELETE ON "CallbackRequest" FOR EACH ROW EXECUTE FUNCTION protected_row_delete_guard();
CREATE TRIGGER "CallbackRequest_no_truncate" BEFORE TRUNCATE ON "CallbackRequest" FOR EACH STATEMENT EXECUTE FUNCTION protected_table_no_truncate();
CREATE TRIGGER "CallbackRequest_mock_immutable" BEFORE UPDATE OF mock ON "CallbackRequest" FOR EACH ROW EXECUTE FUNCTION protected_mock_flag_immutable();
