-- Rules the Prisma schema cannot express. Prisma does not diff check constraints, so later migrations leave
-- these alone; changing one means a new hand-written migration. Names follow <Table>_<rule>_check.

-- Identity
ALTER TABLE "User"
  ADD CONSTRAINT "User_rider_role_check" CHECK ("riderId" IS NULL OR "role" = 'RIDER');
ALTER TABLE "Customer"
  ADD CONSTRAINT "Customer_phone_format_check" CHECK ("phone" ~ '^01[3-9][0-9]{8}$');
ALTER TABLE "OtpCode"
  ADD CONSTRAINT "OtpCode_phone_format_check" CHECK ("phone" ~ '^01[3-9][0-9]{8}$'),
  ADD CONSTRAINT "OtpCode_attempts_check" CHECK ("attempts" >= 0);

-- Catalog
ALTER TABLE "Product"
  ADD CONSTRAINT "Product_basePrice_check" CHECK ("basePrice" >= 0),
  ADD CONSTRAINT "Product_compareAtPrice_check" CHECK ("compareAtPrice" >= 0),
  ADD CONSTRAINT "Product_minLeadHours_check" CHECK ("minLeadHours" >= 0);
ALTER TABLE "ProductVariant"
  ADD CONSTRAINT "ProductVariant_persons_check" CHECK ("persons" IN (2, 3, 4, 6, 8, 10)),
  ADD CONSTRAINT "ProductVariant_price_check" CHECK ("price" >= 0);

-- Menus
ALTER TABLE "ProgramMenu"
  ADD CONSTRAINT "ProgramMenu_perHeadPrice_check" CHECK ("perHeadPrice" >= 0),
  ADD CONSTRAINT "ProgramMenu_minGuests_check" CHECK ("minGuests" > 0);
ALTER TABLE "SetMenu"
  ADD CONSTRAINT "SetMenu_pricePerPerson_check" CHECK ("pricePerPerson" >= 0),
  ADD CONSTRAINT "SetMenu_minQty_check" CHECK ("minQty" > 0);

-- Orders
ALTER TABLE "Order"
  ADD CONSTRAINT "Order_subtotal_check" CHECK ("subtotal" >= 0),
  ADD CONSTRAINT "Order_discount_check" CHECK ("discount" >= 0),
  ADD CONSTRAINT "Order_deliveryCharge_check" CHECK ("deliveryCharge" >= 0),
  ADD CONSTRAINT "Order_total_check" CHECK ("total" >= 0),
  ADD CONSTRAINT "Order_total_formula_check"
    CHECK ("total" = "subtotal" - "discount" + COALESCE("deliveryCharge", 0)),
  -- business-rules.md §2.3: an order cannot leave PENDING_CONFIRMATION without a delivery charge.
  ADD CONSTRAINT "Order_deliveryCharge_set_check"
    CHECK ("deliveryCharge" IS NOT NULL OR "status" IN ('PENDING_CONFIRMATION', 'CANCELLED')),
  ADD CONSTRAINT "Order_cancelReason_check" CHECK ("status" <> 'CANCELLED' OR "cancelReason" IS NOT NULL),
  -- Same format as Customer.phone: the SMS and the rider's call go to this number.
  ADD CONSTRAINT "Order_contactPhone_format_check" CHECK ("contactPhone" ~ '^01[3-9][0-9]{8}$');
ALTER TABLE "OrderItem"
  ADD CONSTRAINT "OrderItem_quantity_check" CHECK ("quantity" > 0),
  ADD CONSTRAINT "OrderItem_persons_check" CHECK ("persons" > 0),
  ADD CONSTRAINT "OrderItem_unitPrice_check" CHECK ("unitPrice" >= 0),
  ADD CONSTRAINT "OrderItem_lineTotal_check" CHECK ("lineTotal" = "unitPrice" * "quantity");
ALTER TABLE "Payment"
  ADD CONSTRAINT "Payment_amount_sign_check" CHECK (
    ("refundOfId" IS NULL AND "amount" > 0) OR ("refundOfId" IS NOT NULL AND "amount" < 0)
  );

-- Delivery and events
ALTER TABLE "Rider"
  ADD CONSTRAINT "Rider_phone_format_check" CHECK ("phone" ~ '^01[3-9][0-9]{8}$');
ALTER TABLE "DeliveryZone"
  ADD CONSTRAINT "DeliveryZone_suggestedCharge_check" CHECK ("suggestedCharge" >= 0);
ALTER TABLE "RiderPayout"
  ADD CONSTRAINT "RiderPayout_amount_check" CHECK ("amount" >= 0);
ALTER TABLE "EventBooking"
  ADD CONSTRAINT "EventBooking_guests_check" CHECK ("guests" > 0),
  ADD CONSTRAINT "EventBooking_quotedAmount_check" CHECK ("quotedAmount" >= 0),
  ADD CONSTRAINT "EventBooking_advanceAmount_check" CHECK ("advanceAmount" >= 0),
  ADD CONSTRAINT "EventBooking_cancelReason_check" CHECK ("status" <> 'CANCELLED' OR "cancelReason" IS NOT NULL);

-- Inventory and purchases
ALTER TABLE "InventoryItem"
  ADD CONSTRAINT "InventoryItem_unitCost_check" CHECK ("unitCost" >= 0),
  ADD CONSTRAINT "InventoryItem_reorderLevel_check" CHECK ("reorderLevel" >= 0);
ALTER TABLE "StockMovement"
  ADD CONSTRAINT "StockMovement_unitCost_check" CHECK ("unitCost" >= 0),
  ADD CONSTRAINT "StockMovement_quantity_sign_check" CHECK (
    ("type" IN ('OPENING', 'PURCHASE') AND "quantity" >= 0)
    OR ("type" IN ('CONSUMPTION', 'WASTE') AND "quantity" <= 0)
    OR "type" = 'ADJUSTMENT'
  );
ALTER TABLE "StockDaySnapshot"
  -- Opening and closing may go negative after an over-entered consumption; the snapshot must still be written so
  -- the statement shows the error instead of stopping for that item.
  ADD CONSTRAINT "StockDaySnapshot_quantities_check" CHECK (
    "purchaseQty" >= 0 AND "consumptionQty" >= 0 AND "wasteQty" >= 0
  ),
  ADD CONSTRAINT "StockDaySnapshot_unitCost_check" CHECK ("unitCost" >= 0),
  ADD CONSTRAINT "StockDaySnapshot_closing_formula_check" CHECK (
    "closingQty" = "openingQty" + "purchaseQty" - "consumptionQty" - "wasteQty" + "adjustmentQty"
  );
ALTER TABLE "Purchase"
  ADD CONSTRAINT "Purchase_total_check" CHECK ("total" >= 0),
  ADD CONSTRAINT "Purchase_paidAmount_check" CHECK ("paidAmount" >= 0);
ALTER TABLE "PurchaseLine"
  ADD CONSTRAINT "PurchaseLine_quantity_check" CHECK ("quantity" > 0),
  ADD CONSTRAINT "PurchaseLine_unitCost_check" CHECK ("unitCost" >= 0),
  ADD CONSTRAINT "PurchaseLine_lineTotal_check" CHECK ("lineTotal" >= 0),
  ADD CONSTRAINT "PurchaseLine_item_or_description_check"
    CHECK ("itemId" IS NOT NULL OR "description" IS NOT NULL);
ALTER TABLE "SupplierPayment"
  ADD CONSTRAINT "SupplierPayment_amount_check" CHECK ("amount" > 0);

-- Expenses
ALTER TABLE "Expense"
  ADD CONSTRAINT "Expense_amount_check" CHECK ("amount" >= 0);
ALTER TABLE "RecurringExpense"
  ADD CONSTRAINT "RecurringExpense_amount_check" CHECK ("amount" >= 0),
  ADD CONSTRAINT "RecurringExpense_dates_check" CHECK ("endDate" IS NULL OR "endDate" >= "startDate");

-- Content and system
ALTER TABLE "Review"
  ADD CONSTRAINT "Review_rating_check" CHECK ("rating" BETWEEN 1 AND 5);
ALTER TABLE "BusinessProfile"
  ADD CONSTRAINT "BusinessProfile_singleton_check" CHECK ("singleton");
ALTER TABLE "Counter"
  ADD CONSTRAINT "Counter_value_check" CHECK ("value" >= 0);
