import { PurchaseCategory, StockUnit } from '../../src/generated/prisma/client.js';

export interface InventoryItemSeed {
  slug: string;
  nameBn: string;
  nameEn: string;
  unit: StockUnit;
  /** The stock sheet's "MRP" column. */
  unitCost: string;
  category: PurchaseCategory;
}

/**
 * Stock sheet rows with the owner's unit costs. Units are inferred from the cost (per-piece for roast
 * pieces, whole birds and fish sold by count; per-kg otherwise) and listed in seed-data/README.md to confirm.
 */
export const INVENTORY_ITEMS: readonly InventoryItemSeed[] = [
  {
    slug: 'chini-gura',
    nameBn: 'চিনিগুঁড়া চাল',
    nameEn: 'Chini Gura',
    unit: StockUnit.KG,
    unitCost: '190.00',
    category: PurchaseCategory.GROCERY,
  },
  {
    slug: 'atop',
    nameBn: 'আতপ চাল',
    nameEn: 'Atop',
    unit: StockUnit.KG,
    unitCost: '90.00',
    category: PurchaseCategory.GROCERY,
  },
  {
    slug: 'katari',
    nameBn: 'কাটারি চাল',
    nameEn: 'Katari',
    unit: StockUnit.KG,
    unitCost: '80.00',
    category: PurchaseCategory.GROCERY,
  },
  {
    slug: 'bashmoti',
    nameBn: 'বাসমতি চাল',
    nameEn: 'Bashmoti',
    unit: StockUnit.KG,
    unitCost: '350.00',
    category: PurchaseCategory.GROCERY,
  },
  {
    slug: 'chicken-roast',
    nameBn: 'চিকেন রোস্ট',
    nameEn: 'Chicken Roast',
    unit: StockUnit.PCS,
    unitCost: '42.50',
    category: PurchaseCategory.CHICKEN,
  },
  {
    slug: 'chicken-roast-sonali',
    nameBn: 'চিকেন রোস্ট (সোনালি)',
    nameEn: 'Chicken Roast Sonali',
    unit: StockUnit.PCS,
    unitCost: '65.00',
    category: PurchaseCategory.CHICKEN,
  },
  {
    slug: 'sonali-durus',
    nameBn: 'সোনালি দুরুস',
    nameEn: 'Sonali Durus',
    unit: StockUnit.PCS,
    unitCost: '320.00',
    category: PurchaseCategory.CHICKEN,
  },
  {
    slug: 'durus',
    nameBn: 'দুরুস',
    nameEn: 'Durus',
    unit: StockUnit.PCS,
    unitCost: '220.00',
    category: PurchaseCategory.CHICKEN,
  },
  {
    slug: 'duck',
    nameBn: 'হাঁস',
    nameEn: 'Duck',
    unit: StockUnit.PCS,
    unitCost: '450.00',
    category: PurchaseCategory.CHICKEN,
  },
  {
    slug: 'shutki',
    nameBn: 'শুঁটকি',
    nameEn: 'Shutki',
    unit: StockUnit.KG,
    unitCost: '1250.00',
    category: PurchaseCategory.SHUTKI,
  },
  {
    slug: 'prawn',
    nameBn: 'চিংড়ি',
    nameEn: 'Prawn',
    unit: StockUnit.PCS,
    unitCost: '120.00',
    category: PurchaseCategory.FISH,
  },
  {
    slug: 'pampit',
    nameBn: 'পমফ্রেট (পাম্পিট)',
    nameEn: 'Pampit',
    unit: StockUnit.PCS,
    unitCost: '65.00',
    category: PurchaseCategory.FISH,
  },
  {
    slug: 'rui',
    nameBn: 'রুই মাছ',
    nameEn: 'Rui',
    unit: StockUnit.KG,
    unitCost: '320.00',
    category: PurchaseCategory.FISH,
  },
  {
    slug: 'koral',
    nameBn: 'কোরাল মাছ',
    nameEn: 'Koral',
    unit: StockUnit.KG,
    unitCost: '600.00',
    category: PurchaseCategory.FISH,
  },
  {
    slug: 'orosh-beef',
    nameBn: 'ওরস বিফ',
    nameEn: 'Orosh Beef',
    unit: StockUnit.KG,
    unitCost: '950.00',
    category: PurchaseCategory.BEEF,
  },
  {
    slug: 'mazban-beef',
    nameBn: 'মেজবান বিফ',
    nameEn: 'Mazban Beef',
    unit: StockUnit.KG,
    unitCost: '950.00',
    category: PurchaseCategory.BEEF,
  },
  {
    slug: 'koliza',
    nameBn: 'কলিজা',
    nameEn: 'Koliza',
    unit: StockUnit.KG,
    unitCost: '950.00',
    category: PurchaseCategory.KOLIJA,
  },
  {
    slug: 'vuri',
    nameBn: 'ভুঁড়ি',
    nameEn: 'Vuri',
    unit: StockUnit.KG,
    unitCost: '350.00',
    category: PurchaseCategory.VURI,
  },
];
