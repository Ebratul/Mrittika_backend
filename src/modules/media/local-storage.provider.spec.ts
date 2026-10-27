import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { testConfig } from '../../../test/support/unit.js';
import { LocalStorageProvider } from './local-storage.provider.js';

let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'mcs-media-'));
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe('LocalStorageProvider', () => {
  it('writes, serves and deletes files under the media directory', async () => {
    const storage = new LocalStorageProvider(testConfig({ MEDIA_LOCAL_DIR: dir, PORT: '4100' }));
    await storage.ensureReady();
    expect(storage.isConfigured()).toBe(true);
    await storage.put('products/p1/k/800.webp', Buffer.from('webp'));
    expect(await readFile(join(dir, 'products/p1/k/800.webp'), 'utf8')).toBe('webp');
    expect(storage.publicUrl('products/p1/k/800.webp')).toBe(
      'http://localhost:4100/media/products/p1/k/800.webp',
    );
    await storage.delete(['products/p1/k/800.webp', 'products/p1/k/missing.webp']);
    await expect(readFile(join(dir, 'products/p1/k/800.webp'))).rejects.toThrow();
  });

  it('uses MEDIA_PUBLIC_BASE_URL when set', () => {
    const storage = new LocalStorageProvider(
      testConfig({ MEDIA_LOCAL_DIR: dir, MEDIA_PUBLIC_BASE_URL: 'https://cdn.example.com/media/' }),
    );
    expect(storage.publicUrl('hero/k/400.webp')).toBe(
      'https://cdn.example.com/media/hero/k/400.webp',
    );
  });

  it('refuses keys that leave the media directory', async () => {
    const storage = new LocalStorageProvider(testConfig({ MEDIA_LOCAL_DIR: dir }));
    await expect(storage.put('../outside.webp', Buffer.from('x'))).rejects.toThrow(/escapes/);
    await expect(storage.delete(['gallery/../../etc/passwd'])).rejects.toThrow(/escapes/);
  });
});
