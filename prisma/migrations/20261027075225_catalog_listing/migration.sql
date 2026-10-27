-- AlterTable
ALTER TABLE "Product" ADD COLUMN     "priceFrom" DECIMAL(12,2);

-- CreateIndex
CREATE INDEX "Product_priceFrom_idx" ON "Product"("priceFrom");

-- Backfill: items and combos price from basePrice, dalas from their cheapest live variant.
UPDATE "Product" p
SET "priceFrom" = CASE
  WHEN p."kind" = 'DALA' THEN (
    SELECT MIN(v."price") FROM "ProductVariant" v
    WHERE v."productId" = p."id" AND v."deletedAt" IS NULL AND v."isActive"
  )
  ELSE p."basePrice"
END;

ALTER TABLE "Product" ADD CONSTRAINT "Product_priceFrom_check" CHECK ("priceFrom" >= 0);
