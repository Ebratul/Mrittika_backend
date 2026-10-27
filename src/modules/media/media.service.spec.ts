import sharp from 'sharp';
import { describe, expect, it, vi } from 'vitest';

import { stubLogger } from '../../../test/support/unit.js';
import { detectImageFormat } from './image-format.js';
import { MAX_PARALLEL_DECODES, MAX_WAITING_DECODES, MediaService } from './media.service.js';
import type { StorageProvider } from './storage.provider.js';

class MemoryStorage implements StorageProvider {
  readonly driver = 'local' as const;
  readonly objects = new Map<string, Buffer>();
  constructor(private readonly configured = true) {}
  isConfigured(): boolean {
    return this.configured;
  }
  ensureReady(): Promise<void> {
    return Promise.resolve();
  }
  put(key: string, body: Buffer): Promise<void> {
    this.objects.set(key, body);
    return Promise.resolve();
  }
  delete(keys: readonly string[]): Promise<void> {
    for (const key of keys) this.objects.delete(key);
    return Promise.resolve();
  }
  publicUrl(key: string): string {
    return `https://media.example/${key}`;
  }
}

function service(storage: StorageProvider): MediaService {
  return new MediaService(storage, stubLogger() as never);
}

/** A 2000×1200 JPEG whose EXIF says "rotate 90°" and carries a camera model. */
async function photo(): Promise<Buffer> {
  return sharp({ create: { width: 2000, height: 1200, channels: 3, background: '#b5653a' } })
    .withMetadata({ orientation: 6, exif: { IFD0: { Model: 'Test Camera' } } })
    .jpeg()
    .toBuffer();
}

describe('detectImageFormat', () => {
  it('recognises jpg, png and webp by content, not by name', async () => {
    const pixel = sharp({ create: { width: 1, height: 1, channels: 3, background: '#000' } });
    expect(detectImageFormat(await pixel.clone().jpeg().toBuffer())).toBe('jpeg');
    expect(detectImageFormat(await pixel.clone().png().toBuffer())).toBe('png');
    expect(detectImageFormat(await pixel.clone().webp().toBuffer())).toBe('webp');
    expect(detectImageFormat(await pixel.clone().gif().toBuffer())).toBeNull();
    expect(detectImageFormat(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'))).toBeNull();
  });
});

describe('MediaService.store', () => {
  it('writes WebP variants 400/800/1600 wide, rotated and without metadata', async () => {
    const storage = new MemoryStorage();
    const buffer = await photo();
    const stored = await service(storage).store({ buffer, size: buffer.length }, 'products', 'p1');

    expect(stored.storageKey).toMatch(/^products\/p1\/[0-9a-f-]{36}$/);
    // The EXIF orientation turned the 2000×1200 landscape into a 1200×2000 portrait; the 1600 variant
    // stays 1200 wide rather than being enlarged.
    expect([stored.width, stored.height]).toEqual([1200, 2000]);
    const widths = await Promise.all(
      [400, 800, 1600].map(async (width) => {
        const variant = storage.objects.get(`${stored.storageKey}/${String(width)}.webp`);
        if (!variant) throw new Error(`missing ${String(width)}`);
        const meta = await sharp(variant).metadata();
        expect(meta.format).toBe('webp');
        expect(meta.exif).toBeUndefined();
        return meta.width;
      }),
    );
    expect(widths).toEqual([400, 800, 1200]);
  });

  it('never enlarges a small image', async () => {
    const storage = new MemoryStorage();
    const buffer = await sharp({
      create: { width: 300, height: 200, channels: 3, background: '#fff' },
    })
      .png()
      .toBuffer();
    const stored = await service(storage).store({ buffer, size: buffer.length }, 'gallery', 'a1');
    expect([stored.width, stored.height]).toEqual([300, 200]);
  });

  it('refuses other formats, empty uploads and missing storage', async () => {
    const gif = await sharp({ create: { width: 10, height: 10, channels: 3, background: '#000' } })
      .gif()
      .toBuffer();
    await expect(
      service(new MemoryStorage()).store({ buffer: gif, size: gif.length }, 'hero'),
    ).rejects.toMatchObject({ code: 'UNPROCESSABLE' });
    await expect(service(new MemoryStorage()).store(undefined, 'hero')).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
    });
    const disguised = Buffer.concat([
      Buffer.from([0xff, 0xd8, 0xff]),
      Buffer.from('not really a jpeg'),
    ]);
    await expect(
      service(new MemoryStorage()).store({ buffer: disguised, size: disguised.length }, 'hero'),
    ).rejects.toMatchObject({
      code: 'UNPROCESSABLE',
    });
    await expect(
      service(new MemoryStorage(false)).store({ buffer: gif, size: gif.length }, 'hero'),
    ).rejects.toMatchObject({
      code: 'MEDIA_NOT_CONFIGURED',
    });
  });

  it('removes every variant and builds public URLs', async () => {
    const storage = new MemoryStorage();
    const buffer = await photo();
    const media = service(storage);
    const stored = await media.store({ buffer, size: buffer.length }, 'hero');
    const base = `https://media.example/${stored.storageKey}`;
    expect(media.urls(stored.storageKey, stored.width)).toEqual({
      url: `${base}/800.webp`,
      variants: [
        { width: 400, url: `${base}/400.webp` },
        { width: 800, url: `${base}/800.webp` },
        { width: 1200, url: `${base}/1600.webp` },
      ],
    });
    expect(media.urls('hero/small', 300).variants).toEqual([
      { width: 300, url: 'https://media.example/hero/small/400.webp' },
    ]);
    await media.remove(stored.storageKey);
    expect(storage.objects.size).toBe(0);
  });
});

/** Fails the n-th write; deletes and readiness can fail too. */
class FlakyStorage extends MemoryStorage {
  writes = 0;
  constructor(
    private readonly failOnWrite = 0,
    private readonly failDeletes = false,
  ) {
    super();
  }
  override ensureReady(): Promise<void> {
    return Promise.reject(new Error('connection refused'));
  }
  override put(key: string, body: Buffer): Promise<void> {
    this.writes += 1;
    if (this.writes === this.failOnWrite) return Promise.reject(new Error('disk full'));
    return super.put(key, body);
  }
  override delete(keys: readonly string[]): Promise<void> {
    if (this.failDeletes) return Promise.reject(new Error('timeout'));
    return super.delete(keys);
  }
}

describe('MediaService failures', () => {
  it('keeps booting when storage is not ready', async () => {
    const logger = stubLogger();
    await new MediaService(new FlakyStorage(), logger as never).onApplicationBootstrap();
    expect(logger.warn).toHaveBeenCalledOnce();
  });

  it('removes the variants already written when a later write fails', async () => {
    const storage = new FlakyStorage(3);
    const buffer = await photo();
    await expect(
      service(storage).store({ buffer, size: buffer.length }, 'gallery', 'a1'),
    ).rejects.toMatchObject({ code: 'SERVICE_UNAVAILABLE' });
    expect(storage.objects.size).toBe(0);
  });

  it('does not fail a delete when storage is down', async () => {
    const logger = stubLogger();
    await new MediaService(new FlakyStorage(0, true), logger as never).remove('hero/k');
    expect(logger.warn).toHaveBeenCalledOnce();
  });
});

describe('MediaService.saveOrDiscard', () => {
  it('deletes the stored variants when the database write fails', async () => {
    const storage = new MemoryStorage();
    const media = service(storage);
    const buffer = await photo();
    const stored = await media.store({ buffer, size: buffer.length }, 'hero', 'slide-1');
    await expect(
      media.saveOrDiscard(stored, () => Promise.reject(new Error('row was deleted'))),
    ).rejects.toThrow('row was deleted');
    expect(storage.objects.size).toBe(0);
    await expect(media.saveOrDiscard(stored, () => Promise.resolve('saved'))).resolves.toBe(
      'saved',
    );
  });
});

/** Holds every write until released, so uploads pile up inside the service. */
class StalledStorage extends MemoryStorage {
  writes = 0;
  private readonly held: (() => void)[] = [];
  override put(key: string, body: Buffer): Promise<void> {
    this.writes += 1;
    return new Promise<void>((resolve) => this.held.push(resolve)).then(() => super.put(key, body));
  }
  releaseAll(): void {
    for (const resume of this.held.splice(0)) resume();
  }
}

describe('MediaService upload concurrency', () => {
  it('processes two images at a time, queues a few and refuses the rest with 503', async () => {
    const storage = new StalledStorage();
    const media = service(storage);
    const buffer = await sharp({
      create: { width: 50, height: 50, channels: 3, background: '#b5653a' },
    })
      .jpeg()
      .toBuffer();
    const upload = () => media.store({ buffer, size: buffer.length }, 'gallery', 'a1');
    const accepted = Array.from({ length: MAX_PARALLEL_DECODES + MAX_WAITING_DECODES }, upload);
    await expect(upload()).rejects.toMatchObject({
      code: 'SERVICE_UNAVAILABLE',
      headers: { 'Retry-After': '5' },
    });
    await vi.waitFor(() => {
      expect(storage.writes).toBe(MAX_PARALLEL_DECODES);
    });
    // Release writes until the queue drains; each finished image lets the next one in.
    const done = Promise.all(accepted);
    while (storage.objects.size < accepted.length * 3) {
      storage.releaseAll();
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
    await expect(done).resolves.toHaveLength(accepted.length);
  });
});
