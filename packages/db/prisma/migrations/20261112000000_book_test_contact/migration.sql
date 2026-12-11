-- Book Test contact details on the store order: full name (required by the API for lab orders),
-- the OTP-verified mobile, and an optional email. Nullable: pharmacy orders and older rows have none.

-- AlterTable
ALTER TABLE "StoreOrder" ADD COLUMN     "contactEmail" TEXT,
ADD COLUMN     "contactMobile" TEXT,
ADD COLUMN     "contactName" TEXT;
