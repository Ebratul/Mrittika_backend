import {
  CreateBucketCommand,
  DeleteObjectsCommand,
  HeadBucketCommand,
  PutBucketPolicyCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';

import { type AppConfig } from '../../config/app-config.js';
import type { StorageProvider } from './media.interface.js';
import { IMMUTABLE_CACHE } from './storage.provider.js';

/** MinIO (path-style, bucket created and opened on startup) and AWS S3 / R2 (bucket managed outside). */
export class S3StorageProvider implements StorageProvider {
  readonly driver: 'minio' | 's3';
  private readonly bucket: string;
  private readonly baseUrl: string | undefined;
  private readonly client: S3Client | null;

  constructor(config: AppConfig) {
    this.driver = config.get('STORAGE_DRIVER') === 's3' ? 's3' : 'minio';
    this.bucket = config.get('S3_BUCKET');
    this.baseUrl = config.get('MEDIA_PUBLIC_BASE_URL');
    const accessKeyId = config.get('S3_ACCESS_KEY');
    const secretAccessKey = config.get('S3_SECRET_KEY');
    const endpoint = config.get('S3_ENDPOINT');
    const complete =
      accessKeyId && secretAccessKey && this.baseUrl && (this.driver === 's3' || endpoint);
    this.client = complete
      ? new S3Client({
          region: config.get('S3_REGION'),
          endpoint,
          forcePathStyle: this.driver === 'minio',
          credentials: { accessKeyId, secretAccessKey },
        })
      : null;
  }

  isConfigured(): boolean {
    return this.client !== null;
  }

  private s3(): S3Client {
    if (!this.client) throw new Error('Media storage is not configured');
    return this.client;
  }

  async ensureReady(): Promise<void> {
    if (this.driver !== 'minio') return;
    const client = this.s3();
    try {
      await client.send(new HeadBucketCommand({ Bucket: this.bucket }));
    } catch {
      await client.send(new CreateBucketCommand({ Bucket: this.bucket }));
    }
    // Only processed WebP variants are ever written, so the whole bucket may be read anonymously.
    const policy = {
      Version: '2012-10-17',
      Statement: [
        {
          Effect: 'Allow',
          Principal: { AWS: ['*'] },
          Action: ['s3:GetObject'],
          Resource: [`arn:aws:s3:::${this.bucket}/*`],
        },
      ],
    };
    await client.send(
      new PutBucketPolicyCommand({ Bucket: this.bucket, Policy: JSON.stringify(policy) }),
    );
  }

  async put(key: string, body: Buffer, contentType: string): Promise<void> {
    await this.s3().send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: body,
        ContentType: contentType,
        CacheControl: IMMUTABLE_CACHE,
      }),
    );
  }

  async delete(keys: readonly string[]): Promise<void> {
    if (keys.length === 0) return;
    await this.s3().send(
      new DeleteObjectsCommand({
        Bucket: this.bucket,
        Delete: { Objects: keys.map((Key) => ({ Key })), Quiet: true },
      }),
    );
  }

  publicUrl(key: string): string {
    return `${this.baseUrl ?? ''}/${key}`;
  }
}
