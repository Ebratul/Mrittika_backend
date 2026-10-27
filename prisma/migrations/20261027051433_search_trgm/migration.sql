-- Trigram search (Phase 5) on product names and customer phone numbers.
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- CreateIndex
CREATE INDEX "Customer_phone_trgm_idx" ON "Customer" USING GIN ("phone" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "Product_nameBn_trgm_idx" ON "Product" USING GIN ("nameBn" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "Product_nameEn_trgm_idx" ON "Product" USING GIN ("nameEn" gin_trgm_ops);
