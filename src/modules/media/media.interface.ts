export interface ImageUrls {
  /** The 800 px variant: a sensible default for cards and content. */
  url: string;
  variants: { width: number; url: string }[];
}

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
