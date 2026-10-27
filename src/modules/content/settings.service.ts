import { HttpStatus, Injectable } from '@nestjs/common';

import { CacheTag } from '../../common/cache/cache-tags.js';
import { CacheVersionService } from '../../common/cache/cache-version.service.js';
import { AppError } from '../../common/errors/app-error.js';
import { ErrorCode } from '../../common/errors/error-code.js';
import { type Locale, pick, pickOptional } from '../../common/i18n/locale.js';
import { type BusinessProfile, Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditContext } from '../audit/audit-context.js';
import type { BusinessProfileDto, BusinessProfileWrite } from './content.schemas.js';
import {
  parseSetting,
  PUBLIC_SETTING_KEYS,
  SETTING_KEYS,
  type SettingKey,
  SETTINGS,
} from './settings.registry.js';

function toProfile(row: BusinessProfile, locale: Locale): BusinessProfileDto {
  return {
    nameBn: row.nameBn,
    nameEn: row.nameEn,
    name: pick(locale, row.nameBn, row.nameEn),
    taglineBn: row.taglineBn,
    taglineEn: row.taglineEn,
    tagline: pickOptional(locale, row.taglineBn, row.taglineEn),
    ownerName: row.ownerName,
    photoUrl: row.photoUrl,
    addressBn: row.addressBn,
    addressEn: row.addressEn,
    address: pick(locale, row.addressBn, row.addressEn),
    phones: row.phones,
    whatsapp: row.whatsapp,
    email: row.email,
    mapUrl: row.mapUrl,
    social: row.social as BusinessProfileDto['social'],
    stats: row.stats as BusinessProfileDto['stats'],
    updatedAt: row.updatedAt.toISOString(),
  };
}

@Injectable()
export class SettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditContext,
    private readonly cache: CacheVersionService,
  ) {}

  /** Stored values over registry defaults; a stored value that no longer validates falls back too. */
  async values(keys: readonly SettingKey[]): Promise<Record<string, unknown>> {
    const rows = await this.prisma.siteSetting.findMany({ where: { key: { in: [...keys] } } });
    const stored = new Map(rows.map((row) => [row.key, row.value]));
    return Object.fromEntries(
      keys.map((key) => {
        const parsed = SETTINGS[key].schema.safeParse(stored.get(key));
        return [key, parsed.success ? parsed.data : SETTINGS[key].defaultValue];
      }),
    );
  }

  publicValues(): Promise<Record<string, unknown>> {
    return this.values(PUBLIC_SETTING_KEYS);
  }

  allValues(): Promise<Record<string, unknown>> {
    return this.values(SETTING_KEYS);
  }

  async set(key: SettingKey, value: unknown): Promise<Record<string, unknown>> {
    let parsed: unknown;
    try {
      parsed = parseSetting(key, value);
    } catch {
      throw new AppError(
        ErrorCode.VALIDATION_FAILED,
        `Invalid value for ${key}`,
        HttpStatus.BAD_REQUEST,
        [{ path: 'value', message: 'does not match the setting type' }],
      );
    }
    this.audit.setBefore(await this.values([key]));
    this.audit.setEntityId(key);
    const json = parsed === null ? Prisma.JsonNull : (parsed as Prisma.InputJsonValue);
    await this.prisma.siteSetting.upsert({
      where: { key },
      create: { key, value: json },
      update: { value: json },
    });
    await this.cache.bump(CacheTag.Settings);
    return this.values([key]);
  }

  async profile(locale: Locale): Promise<BusinessProfileDto> {
    const row = await this.prisma.businessProfile.findUnique({ where: { singleton: true } });
    if (!row)
      throw new AppError(ErrorCode.NOT_FOUND, 'Business profile not set up', HttpStatus.NOT_FOUND);
    return toProfile(row, locale);
  }

  async saveProfile(body: BusinessProfileWrite): Promise<BusinessProfileDto> {
    const before = await this.prisma.businessProfile.findUnique({ where: { singleton: true } });
    if (before) this.audit.setBefore(toProfile(before, 'bn'));
    const row = await this.prisma.businessProfile.upsert({
      where: { singleton: true },
      create: body,
      update: body,
    });
    this.audit.setEntityId(row.id);
    await this.cache.bump(CacheTag.Settings);
    return toProfile(row, 'bn');
  }
}
