-- CreateEnum
CREATE TYPE "Locale" AS ENUM ('bn', 'en');

-- AlterTable
ALTER TABLE "EventBooking" ADD COLUMN     "locale" "Locale" NOT NULL DEFAULT 'bn';

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "locale" "Locale" NOT NULL DEFAULT 'bn';
