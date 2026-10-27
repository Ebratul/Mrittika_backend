import { CategoryType } from '../../src/generated/prisma/client.js';

export interface CategorySeed {
  slug: string;
  nameBn: string;
  nameEn: string;
  type: CategoryType;
}

/** Website menu categories, in display order. */
export const CATEGORIES: readonly CategorySeed[] = [
  {
    slug: 'chicken-items',
    nameBn: 'চিকেন আইটেম',
    nameEn: 'Chicken Items',
    type: CategoryType.A_LA_CARTE,
  },
  { slug: 'beef-items', nameBn: 'বিফ আইটেম', nameEn: 'Beef Items', type: CategoryType.A_LA_CARTE },
  {
    slug: 'mutton-items',
    nameBn: 'মাটন আইটেম',
    nameEn: 'Mutton Items',
    type: CategoryType.A_LA_CARTE,
  },
  { slug: 'fish-items', nameBn: 'ফিশ আইটেম', nameEn: 'Fish Items', type: CategoryType.A_LA_CARTE },
  {
    slug: 'rice-biryani-polao',
    nameBn: 'ভাত / বিরিয়ানি / পোলাও',
    nameEn: 'Rice / Biryani / Polao',
    type: CategoryType.A_LA_CARTE,
  },
  {
    slug: 'bhorta-bhaji',
    nameBn: 'ভর্তা ও ভাজি',
    nameEn: 'Bhorta & Bhaji',
    type: CategoryType.A_LA_CARTE,
  },
  { slug: 'desserts', nameBn: 'ডেজার্ট', nameEn: 'Desserts', type: CategoryType.A_LA_CARTE },
  { slug: 'drinks', nameBn: 'পানীয়', nameEn: 'Drinks', type: CategoryType.A_LA_CARTE },
  { slug: 'dala', nameBn: 'ডালা', nameEn: 'Dala', type: CategoryType.DALA },
  {
    slug: 'program-menu',
    nameBn: 'প্রোগ্রাম ম্যানু',
    nameEn: 'Program Menu',
    type: CategoryType.PROGRAM,
  },
  { slug: 'set-menu', nameBn: 'সেট ম্যানু', nameEn: 'Set Menu', type: CategoryType.SET },
];

export const DALA_PERSONS = [2, 3, 4, 6, 8, 10] as const;

export interface DalaSeed {
  slug: string;
  /** Prefix of the variant SKUs: `<skuPrefix>-<persons>`. */
  skuPrefix: string;
  nameBn: string;
  nameEn: string;
}

/** Dala names as written in the owner's cash book. */
export const DALAS: readonly DalaSeed[] = [
  {
    slug: 'beef-shahi-dala',
    skuPrefix: 'DALA-BEEF-SHAHI',
    nameBn: 'বিফ শাহী ডালা',
    nameEn: 'Beef Shahi Dala',
  },
  {
    slug: 'mutton-shahi-dala',
    skuPrefix: 'DALA-MUTTON-SHAHI',
    nameBn: 'মাটন শাহী ডালা',
    nameEn: 'Mutton Shahi Dala',
  },
  {
    slug: 'khandani-dala',
    skuPrefix: 'DALA-KHANDANI',
    nameBn: 'খানদানি ডালা',
    nameEn: 'Khandani Dala',
  },
  {
    slug: 'double-khandani-dala',
    skuPrefix: 'DALA-DOUBLE-KHANDANI',
    nameBn: 'ডাবল খানদানি ডালা',
    nameEn: 'Double Khandani Dala',
  },
  {
    slug: 'majbani-polaw-dala',
    skuPrefix: 'DALA-MAJBANI-POLAW',
    nameBn: 'মেজবানি পোলাও ডালা',
    nameEn: 'Majbani Polaw Dala',
  },
  {
    slug: 'othity-appayan-dala',
    skuPrefix: 'DALA-OTHITY-APPAYAN',
    nameBn: 'অতিথি আপ্যায়ন ডালা',
    nameEn: 'Othity Appayan Dala',
  },
];

export interface ItemSeed {
  categorySlug: string;
  slug: string;
  nameBn: string;
  nameEn: string;
}

/**
 * Starter à la carte items so every category has something to show. Dishes come from the stock sheet's
 * ingredients and the website's category names; the owner confirms or replaces the list.
 */
export const A_LA_CARTE_ITEMS: readonly ItemSeed[] = [
  {
    categorySlug: 'chicken-items',
    slug: 'chicken-roast',
    nameBn: 'চিকেন রোস্ট',
    nameEn: 'Chicken Roast',
  },
  {
    categorySlug: 'chicken-items',
    slug: 'sonali-chicken-roast',
    nameBn: 'সোনালি চিকেন রোস্ট',
    nameEn: 'Sonali Chicken Roast',
  },
  {
    categorySlug: 'chicken-items',
    slug: 'chicken-durus',
    nameBn: 'মুরগির দুরুস',
    nameEn: 'Chicken Durus',
  },
  {
    categorySlug: 'beef-items',
    slug: 'mezbani-beef',
    nameBn: 'মেজবানি গরুর মাংস',
    nameEn: 'Mezbani Beef',
  },
  {
    categorySlug: 'beef-items',
    slug: 'beef-kala-bhuna',
    nameBn: 'গরুর কালা ভুনা',
    nameEn: 'Beef Kala Bhuna',
  },
  {
    categorySlug: 'beef-items',
    slug: 'beef-kolija-bhuna',
    nameBn: 'কলিজা ভুনা',
    nameEn: 'Kolija Bhuna',
  },
  {
    categorySlug: 'mutton-items',
    slug: 'mutton-rezala',
    nameBn: 'খাসির রেজালা',
    nameEn: 'Mutton Rezala',
  },
  {
    categorySlug: 'mutton-items',
    slug: 'mutton-leg-roast',
    nameBn: 'খাসির লেগ রোস্ট',
    nameEn: 'Mutton Leg Roast',
  },
  {
    categorySlug: 'fish-items',
    slug: 'rui-fish-curry',
    nameBn: 'রুই মাছের দোপেঁয়াজা',
    nameEn: 'Rui Fish Dopiaza',
  },
  {
    categorySlug: 'fish-items',
    slug: 'koral-fish-fry',
    nameBn: 'কোরাল মাছ ফ্রাই',
    nameEn: 'Koral Fish Fry',
  },
  {
    categorySlug: 'fish-items',
    slug: 'prawn-malaikari',
    nameBn: 'চিংড়ি মালাইকারি',
    nameEn: 'Prawn Malaikari',
  },
  {
    categorySlug: 'fish-items',
    slug: 'pomfret-fry',
    nameBn: 'পমফ্রেট ফ্রাই',
    nameEn: 'Pomfret Fry',
  },
  {
    categorySlug: 'rice-biryani-polao',
    slug: 'kachchi-biryani',
    nameBn: 'কাচ্চি বিরিয়ানি',
    nameEn: 'Kachchi Biryani',
  },
  {
    categorySlug: 'rice-biryani-polao',
    slug: 'morog-polao',
    nameBn: 'মোরগ পোলাও',
    nameEn: 'Morog Polao',
  },
  {
    categorySlug: 'rice-biryani-polao',
    slug: 'plain-rice',
    nameBn: 'সাদা ভাত',
    nameEn: 'Plain Rice',
  },
  {
    categorySlug: 'bhorta-bhaji',
    slug: 'shutki-bhorta',
    nameBn: 'শুঁটকি ভর্তা',
    nameEn: 'Shutki Bhorta',
  },
  { categorySlug: 'bhorta-bhaji', slug: 'alu-bhorta', nameBn: 'আলু ভর্তা', nameEn: 'Alu Bhorta' },
  {
    categorySlug: 'bhorta-bhaji',
    slug: 'mixed-vegetable-bhaji',
    nameBn: 'মিক্সড সবজি ভাজি',
    nameEn: 'Mixed Vegetable Bhaji',
  },
  { categorySlug: 'desserts', slug: 'firni', nameBn: 'ফিরনি', nameEn: 'Firni' },
  { categorySlug: 'desserts', slug: 'jorda', nameBn: 'জর্দা', nameEn: 'Jorda' },
  { categorySlug: 'desserts', slug: 'mishti-doi', nameBn: 'মিষ্টি দই', nameEn: 'Mishti Doi' },
  { categorySlug: 'drinks', slug: 'borhani', nameBn: 'বোরহানি', nameEn: 'Borhani' },
  { categorySlug: 'drinks', slug: 'soft-drink', nameBn: 'কোমল পানীয়', nameEn: 'Soft Drink' },
];
