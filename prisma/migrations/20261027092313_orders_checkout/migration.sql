-- Phase 6: checkout payment intent, booking contact snapshot and lifecycle timestamps.

CREATE TYPE "PaymentIntent" AS ENUM ('COD', 'BKASH', 'NAGAD');

ALTER TABLE "Order" ADD COLUMN "paymentIntent" "PaymentIntent",
ADD COLUMN "paymentTrxId" TEXT;

-- A transaction id only makes sense for mobile money.
ALTER TABLE "Order"
  ADD CONSTRAINT "Order_paymentTrxId_check" CHECK ("paymentTrxId" IS NULL OR "paymentIntent" IN ('BKASH', 'NAGAD'));

ALTER TABLE "EventBooking" ADD COLUMN "cancelledAt" TIMESTAMPTZ(3),
ADD COLUMN "completedAt" TIMESTAMPTZ(3),
ADD COLUMN "confirmedAt" TIMESTAMPTZ(3),
ADD COLUMN "contactName" TEXT,
ADD COLUMN "contactPhone" TEXT,
ADD COLUMN "quoteNote" TEXT,
ADD COLUMN "quotedAt" TIMESTAMPTZ(3);

-- Existing requests take their contact from the customer they belong to.
UPDATE "EventBooking" AS b
SET "contactName" = COALESCE(c."name", c."phone"), "contactPhone" = c."phone"
FROM "Customer" AS c
WHERE c."id" = b."customerId";

ALTER TABLE "EventBooking" ALTER COLUMN "contactName" SET NOT NULL,
ALTER COLUMN "contactPhone" SET NOT NULL;

ALTER TABLE "EventBooking"
  ADD CONSTRAINT "EventBooking_contactPhone_format_check" CHECK ("contactPhone" ~ '^01[3-9][0-9]{8}$');
