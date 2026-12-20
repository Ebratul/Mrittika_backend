import type { z } from 'zod';

import type {
  ledgerSchema,
  purchaseListQuerySchema,
  purchaseSchema,
  purchaseWriteSchema,
  supplierCreateSchema,
  supplierPaymentCreateSchema,
  supplierPaymentSchema,
  supplierSchema,
  supplierUpdateSchema,
} from './purchase.schemas.js';

export type SupplierCreate = z.infer<typeof supplierCreateSchema>;

export type SupplierUpdate = z.infer<typeof supplierUpdateSchema>;

export type SupplierDto = z.infer<typeof supplierSchema>;

export type SupplierPaymentCreate = z.infer<typeof supplierPaymentCreateSchema>;

export type SupplierPaymentDto = z.infer<typeof supplierPaymentSchema>;

export type LedgerDto = z.infer<typeof ledgerSchema>;

export type PurchaseWrite = z.infer<typeof purchaseWriteSchema>;

export type PurchaseListQuery = z.infer<typeof purchaseListQuerySchema>;

export type PurchaseDto = z.infer<typeof purchaseSchema>;
