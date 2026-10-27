-- CreateIndex
CREATE INDEX "AuditLog_action_createdAt_idx" ON "AuditLog"("action", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "Customer_name_trgm_idx" ON "Customer" USING GIN ("name" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "Order_status_createdAt_idx" ON "Order"("status", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "Order_orderNo_trgm_idx" ON "Order" USING GIN ("orderNo" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "Order_contactPhone_trgm_idx" ON "Order" USING GIN ("contactPhone" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "Order_contactName_trgm_idx" ON "Order" USING GIN ("contactName" gin_trgm_ops);
