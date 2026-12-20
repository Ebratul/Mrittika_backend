import { Global, Module } from '@nestjs/common';

import { AppConfig } from '../../config/app-config.js';
import { LocalStorageProvider } from './local-storage.provider.js';
import type { StorageProvider } from './media.interface.js';
import { MediaService } from './media.service.js';
import { S3StorageProvider } from './s3-storage.provider.js';
import { STORAGE_PROVIDER } from './storage.provider.js';

/** Development answers 503 on upload instead, so the API runs without MinIO; production refuses to start. */
export function createStorage(config: AppConfig): StorageProvider {
  const storage =
    config.get('STORAGE_DRIVER') === 'local'
      ? new LocalStorageProvider(config)
      : new S3StorageProvider(config);
  // The local driver would otherwise hand out http://localhost URLs.
  if (config.isProduction && (!storage.isConfigured() || !config.get('MEDIA_PUBLIC_BASE_URL'))) {
    throw new Error(
      'Media storage is not configured: set MEDIA_PUBLIC_BASE_URL, and S3_ACCESS_KEY and S3_SECRET_KEY (plus S3_ENDPOINT for minio) unless STORAGE_DRIVER=local',
    );
  }
  return storage;
}

@Global()
@Module({
  providers: [
    MediaService,
    {
      provide: STORAGE_PROVIDER,
      inject: [AppConfig],
      useFactory: createStorage,
    },
  ],
  exports: [MediaService, STORAGE_PROVIDER],
})
export class MediaModule {}
