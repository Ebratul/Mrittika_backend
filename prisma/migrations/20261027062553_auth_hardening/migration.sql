/*
  Warnings:

  - Added the required column `subjectType` to the `RefreshToken` table without a default value. This is not possible if the table is not empty.

*/
-- CreateEnum
CREATE TYPE "RefreshSubject" AS ENUM ('USER', 'CUSTOMER');

-- AlterTable
ALTER TABLE "Customer" ADD COLUMN     "isBlocked" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "lastLoginAt" TIMESTAMPTZ(3),
ADD COLUMN     "tokenVersion" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "OtpCode" ADD COLUMN     "ipHash" TEXT;

-- AlterTable
ALTER TABLE "RefreshToken" ADD COLUMN     "customerId" UUID,
ADD COLUMN     "subjectType" "RefreshSubject" NOT NULL,
ALTER COLUMN "userId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "failedLoginCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "lastFailedLoginAt" TIMESTAMPTZ(3),
ADD COLUMN     "lockedUntil" TIMESTAMPTZ(3),
ADD COLUMN     "mustChangePassword" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "passwordChangedAt" TIMESTAMPTZ(3),
ADD COLUMN     "tokenVersion" INTEGER NOT NULL DEFAULT 0;

-- CreateIndex
CREATE INDEX "RefreshToken_customerId_idx" ON "RefreshToken"("customerId");

-- AddForeignKey
ALTER TABLE "RefreshToken" ADD CONSTRAINT "RefreshToken_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Hand-written checks (Prisma does not track check constraints).
ALTER TABLE "User"
  ADD CONSTRAINT "User_tokenVersion_check" CHECK ("tokenVersion" >= 0),
  ADD CONSTRAINT "User_failedLoginCount_check" CHECK ("failedLoginCount" >= 0);
ALTER TABLE "Customer"
  ADD CONSTRAINT "Customer_tokenVersion_check" CHECK ("tokenVersion" >= 0);
-- Existing rows predate customer sessions and all belong to staff.
ALTER TABLE "RefreshToken"
  ADD CONSTRAINT "RefreshToken_subject_check" CHECK (
    ("subjectType" = 'USER' AND "userId" IS NOT NULL AND "customerId" IS NULL)
    OR ("subjectType" = 'CUSTOMER' AND "customerId" IS NOT NULL AND "userId" IS NULL)
  );
