import { ProgramTier } from '../../src/generated/prisma/client.js';

export interface ProgramMenuSeed {
  tier: ProgramTier;
  nameBn: string;
  nameEn: string;
}

export const PROGRAM_MENUS: readonly ProgramMenuSeed[] = [
  { tier: ProgramTier.BASIC, nameBn: 'বেসিক প্রোগ্রাম ম্যানু', nameEn: 'Basic Program Menu' },
  {
    tier: ProgramTier.STANDARD,
    nameBn: 'স্ট্যান্ডার্ড প্রোগ্রাম ম্যানু',
    nameEn: 'Standard Program Menu',
  },
  {
    tier: ProgramTier.PREMIUM,
    nameBn: 'প্রিমিয়াম প্রোগ্রাম ম্যানু',
    nameEn: 'Premium Program Menu',
  },
];

export interface SetMenuSeed {
  slug: string;
  nameBn: string;
  nameEn: string;
}

/** Two numbered slots until the owner sends the real set menu list. */
export const SET_MENUS: readonly SetMenuSeed[] = [
  { slug: 'set-menu-1', nameBn: 'সেট ম্যানু ১', nameEn: 'Set Menu 1' },
  { slug: 'set-menu-2', nameBn: 'সেট ম্যানু ২', nameEn: 'Set Menu 2' },
];
