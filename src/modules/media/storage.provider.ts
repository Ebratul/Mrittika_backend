/** Where processed images live. Chosen by STORAGE_DRIVER (ADR 0009); the rest of the app only sees this. */
export interface StorageProvider {
  readonly driver: 'minio' | 's3' | 'local';
  /** False when the driver's credentials or base URL are missing; uploads then answer 503. */
  isConfigured(): boolean;
  /** Creates the bucket (or directory) if needed and makes processed images publicly readable. */
  ensureReady(): Promise<void>;
  put(key: string, body: Buffer, contentType: string): Promise<void>;
  delete(keys: readonly string[]): Promise<void>;
  publicUrl(key: string): string;
}

export const STORAGE_PROVIDER = Symbol('STORAGE_PROVIDER');

/** Uploaded images are content-addressed by a fresh key, so browsers and CDNs may cache them forever. */
export const IMMUTABLE_CACHE = 'public, max-age=31536000, immutable';
