import { describe, expect, it } from 'vitest';

import { testConfig } from '../../../test/support/unit.js';
import { createStorage } from './media.module.js';

const s3Keys = {
  S3_ENDPOINT: 'http://minio:9000',
  S3_ACCESS_KEY: 'media-user',
  S3_SECRET_KEY: 'media-secret-0123456789',
  MEDIA_PUBLIC_BASE_URL: 'https://media.example.com/mrittika-media',
};

describe('createStorage', () => {
  it('refuses to start in production without storage keys', () => {
    expect(() => createStorage(testConfig({ NODE_ENV: 'production' }))).toThrow(/not configured/);
    expect(() =>
      createStorage(testConfig({ NODE_ENV: 'production', STORAGE_DRIVER: 'local' })),
    ).toThrow(/MEDIA_PUBLIC_BASE_URL/);
  });

  it('builds the configured driver', () => {
    expect(createStorage(testConfig({ NODE_ENV: 'production', ...s3Keys })).driver).toBe('minio');
    expect(
      createStorage(testConfig({ NODE_ENV: 'production', ...s3Keys, STORAGE_DRIVER: 's3' })).driver,
    ).toBe('s3');
    expect(
      createStorage(
        testConfig({
          NODE_ENV: 'production',
          STORAGE_DRIVER: 'local',
          MEDIA_PUBLIC_BASE_URL: 'https://mrittikacateringservice.com/media',
        }),
      ).driver,
    ).toBe('local');
    expect(createStorage(testConfig({ NODE_ENV: 'development' })).isConfigured()).toBe(false);
  });
});
