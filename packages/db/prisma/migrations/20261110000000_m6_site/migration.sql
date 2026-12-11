-- Milestone 6: callback requests from the public hospital site ("call me back" for an exact
-- estimate, outstation help, contact and referring doctors). Same rules as the other public-form
-- records (M4): normalised mobile, hard delete only by nmh_maintenance and only for MOCK rows,
-- immutable mock flag, and MOCK rows only from the seed.
-- CreateEnum
CREATE TYPE "CallbackKind" AS ENUM ('estimate', 'outstation', 'contact', 'referrer');

-- CreateEnum
CREATE TYPE "CallbackStatus" AS ENUM ('received', 'called', 'closed');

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
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "mock" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "CallbackRequest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CallbackRequest_refCode_key" ON "CallbackRequest"("refCode");

-- CreateIndex
CREATE INDEX "CallbackRequest_status_createdAt_idx" ON "CallbackRequest"("status", "createdAt");

-- CreateIndex
CREATE INDEX "CallbackRequest_serviceId_idx" ON "CallbackRequest"("serviceId");

-- CreateIndex
CREATE INDEX "CallbackRequest_handledById_idx" ON "CallbackRequest"("handledById");

-- AddForeignKey
ALTER TABLE "CallbackRequest" ADD CONSTRAINT "CallbackRequest_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "Service"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CallbackRequest" ADD CONSTRAINT "CallbackRequest_handledById_fkey" FOREIGN KEY ("handledById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "CallbackRequest" ADD CONSTRAINT "CallbackRequest_mobile_fmt" CHECK ("mobile" ~ '^[6-9][0-9]{9}$');
ALTER TABLE "CallbackRequest" ADD CONSTRAINT "CallbackRequest_handled_pair_chk" CHECK (("handledAt" IS NULL) = ("handledById" IS NULL));

CREATE TRIGGER "CallbackRequest_no_hard_delete" BEFORE DELETE ON "CallbackRequest" FOR EACH ROW EXECUTE FUNCTION protected_row_delete_guard();
CREATE TRIGGER "CallbackRequest_no_truncate" BEFORE TRUNCATE ON "CallbackRequest" FOR EACH STATEMENT EXECUTE FUNCTION protected_table_no_truncate();
CREATE TRIGGER "CallbackRequest_mock_immutable" BEFORE UPDATE OF mock ON "CallbackRequest" FOR EACH ROW EXECUTE FUNCTION protected_mock_flag_immutable();
CREATE TRIGGER "CallbackRequest_mock_insert_guard" BEFORE INSERT ON "CallbackRequest" FOR EACH ROW EXECUTE FUNCTION mock_insert_guard();