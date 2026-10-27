import { randomUUID } from 'node:crypto';

import { HttpStatus, Inject, Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import sharp, { type Sharp } from 'sharp';

import { ConcurrencyLimiter } from '../../common/concurrency/concurrency-limiter.js';
import { AppError } from '../../common/errors/app-error.js';
import { ErrorCode } from '../../common/errors/error-code.js';
import { detectImageFormat } from './image-format.js';
import {
  type ImageUrls,
  imageUrls,
  VARIANT_WIDTHS,
  variantKey,
  variantKeys,
} from './image-urls.js';
import { STORAGE_PROVIDER, type StorageProvider } from './storage.provider.js';

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
// Guards sharp against decompression bombs: a 5 MB file may still claim enormous dimensions.
const MAX_INPUT_PIXELS = 40_000_000;
const WEBP_QUALITY = 80;
// A 40-megapixel decode holds about 160 MB of pixels; two at a time keep a small VPS out of swap. The admin
// uploads a handful of photos at once, so a short queue absorbs that and anything beyond it is refused.
export const MAX_PARALLEL_DECODES = 2;
export const MAX_WAITING_DECODES = 8;
const BUSY_RETRY_SECONDS = 5;

export type MediaFolder = 'products' | 'gallery' | 'hero';

/** The parts of a multer file the service reads. */
export interface UploadedImage {
  buffer: Buffer;
  size: number;
}

export interface StoredImage {
  storageKey: string;
  width: number;
  height: number;
}

function notConfigured(): AppError {
  return new AppError(
    ErrorCode.MEDIA_NOT_CONFIGURED,
    'Image storage is not configured on this server',
    HttpStatus.SERVICE_UNAVAILABLE,
  );
}

function busy(): AppError {
  return new AppError(
    ErrorCode.SERVICE_UNAVAILABLE,
    'Too many images are being processed; try again shortly',
    HttpStatus.SERVICE_UNAVAILABLE,
    undefined,
    { 'Retry-After': String(BUSY_RETRY_SECONDS) },
  );
}

function unsupported(message = 'Images must be jpg, png or webp'): AppError {
  return new AppError(ErrorCode.UNPROCESSABLE, message, HttpStatus.UNPROCESSABLE_ENTITY);
}

/**
 * Takes an uploaded image, checks it is really a jpg/png/webp, applies its orientation, drops EXIF and other
 * metadata, and stores WebP variants 400/800/1600 px wide (never enlarged). Only these variants are kept.
 */
@Injectable()
export class MediaService implements OnApplicationBootstrap {
  private readonly decodes = new ConcurrencyLimiter(
    MAX_PARALLEL_DECODES,
    MAX_WAITING_DECODES,
    busy,
  );

  constructor(
    @Inject(STORAGE_PROVIDER) private readonly storage: StorageProvider,
    @InjectPinoLogger(MediaService.name) private readonly logger: PinoLogger,
  ) {}

  /** A storage outage must not stop the API; uploads report it when they happen. */
  async onApplicationBootstrap(): Promise<void> {
    if (!this.storage.isConfigured()) return;
    try {
      await this.storage.ensureReady();
    } catch (error) {
      this.logger.warn({ err: error, driver: this.storage.driver }, 'Media storage not ready');
    }
  }

  urls(storageKey: string, storedWidth: number): ImageUrls {
    return imageUrls(storageKey, storedWidth, (key) => this.storage.publicUrl(key));
  }

  async store(
    file: UploadedImage | undefined,
    folder: MediaFolder,
    ownerId?: string,
  ): Promise<StoredImage> {
    if (!this.storage.isConfigured()) throw notConfigured();
    if (!file || file.size === 0) {
      throw new AppError(
        ErrorCode.VALIDATION_FAILED,
        'Attach an image in the "file" field',
        HttpStatus.BAD_REQUEST,
        [{ path: 'file', message: 'required' }],
      );
    }
    if (file.size > MAX_IMAGE_BYTES) {
      throw new AppError(
        ErrorCode.PAYLOAD_TOO_LARGE,
        'Images must be at most 5 MB',
        HttpStatus.PAYLOAD_TOO_LARGE,
      );
    }
    if (!detectImageFormat(file.buffer)) throw unsupported();
    const { buffer } = file;
    return this.decodes.run(() => this.storeVariants(buffer, folder, ownerId));
  }

  private async storeVariants(
    buffer: Buffer,
    folder: MediaFolder,
    ownerId: string | undefined,
  ): Promise<StoredImage> {
    let base: Sharp;
    try {
      base = sharp(buffer, { limitInputPixels: MAX_INPUT_PIXELS, failOn: 'error' }).rotate();
      await base.metadata();
    } catch {
      throw unsupported('The image could not be read');
    }

    const storageKey = [folder, ownerId, randomUUID()].filter(Boolean).join('/');
    const written: string[] = [];
    let largest = { width: 0, height: 0 };
    try {
      for (const width of VARIANT_WIDTHS) {
        const { data, info } = await base
          .clone()
          .resize({ width, withoutEnlargement: true })
          .webp({ quality: WEBP_QUALITY })
          .toBuffer({ resolveWithObject: true });
        const key = variantKey(storageKey, width);
        await this.storage.put(key, data, 'image/webp');
        written.push(key);
        largest = { width: info.width, height: info.height };
      }
    } catch (error) {
      await this.removeKeys(written);
      if (error instanceof AppError) throw error;
      this.logger.error({ err: error }, 'Storing image variants failed');
      throw new AppError(
        ErrorCode.SERVICE_UNAVAILABLE,
        'Image storage is unavailable',
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }
    return { storageKey, ...largest };
  }

  /** Removes every variant. Best effort: a stray file is cheaper than a failed delete in the admin. */
  /** Runs the database write for a stored image; if it fails, the files must not stay public. */
  async saveOrDiscard<T>(stored: StoredImage, write: () => Promise<T>): Promise<T> {
    try {
      return await write();
    } catch (error) {
      await this.remove(stored.storageKey);
      throw error;
    }
  }

  async remove(storageKey: string | null | undefined): Promise<void> {
    if (storageKey) await this.removeKeys(variantKeys(storageKey));
  }

  private async removeKeys(keys: string[]): Promise<void> {
    if (keys.length === 0 || !this.storage.isConfigured()) return;
    try {
      await this.storage.delete(keys);
    } catch (error) {
      this.logger.warn({ err: error, keys }, 'Deleting stored images failed');
    }
  }
}
