import { DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { createPresignedPost } from '@aws-sdk/s3-presigned-post';
import type { MediaContentType, MediaStorage, StoredObjectInfo, UploadSlot, UploadSlotRequest } from './media.storage.js';

export interface S3MediaStorageOptions {
  bucket: string;
  publicBaseUrl: string;
  region?: string | undefined;
  /** Injected in tests; defaults to a client using the default credential chain. */
  client?: S3Client;
}

function isNotFound(error: unknown): boolean {
  const e = error as { name?: string; $metadata?: { httpStatusCode?: number } };
  // Without s3:ListBucket, S3 answers a missing key with 403 instead of 404.
  const status = e.$metadata?.httpStatusCode;
  return e.name === 'NotFound' || e.name === 'NoSuchKey' || status === 404 || status === 403;
}

export class S3MediaStorage implements MediaStorage {
  private readonly client: S3Client;
  private readonly bucket: string;
  private readonly publicBaseUrl: string;

  constructor(options: S3MediaStorageOptions) {
    this.bucket = options.bucket;
    this.publicBaseUrl = options.publicBaseUrl;
    this.client = options.client ?? new S3Client(options.region === undefined ? {} : { region: options.region });
  }

  async createUploadSlot(request: UploadSlotRequest): Promise<UploadSlot> {
    const { url, fields } = await createPresignedPost(this.client, {
      Bucket: this.bucket,
      Key: request.key,
      Conditions: [
        ['content-length-range', 1, request.maxBytes],
        ['eq', '$Content-Type', request.contentType],
      ],
      Fields: { 'Content-Type': request.contentType },
      Expires: request.expiresInSeconds,
    });
    return { url, fields };
  }

  async head(key: string): Promise<StoredObjectInfo | null> {
    try {
      const out = await this.client.send(new HeadObjectCommand({ Bucket: this.bucket, Key: key }));
      return { sizeBytes: out.ContentLength ?? 0, contentType: out.ContentType };
    } catch (error) {
      if (isNotFound(error)) return null;
      throw error;
    }
  }

  async getObject(key: string, maxBytes: number): Promise<Buffer> {
    const out = await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: key }));
    if (out.ContentLength !== undefined && out.ContentLength > maxBytes) throw new Error('media object too large');
    if (out.Body === undefined) throw new Error('media object has no body');
    const bytes = await out.Body.transformToByteArray();
    if (bytes.byteLength > maxBytes) throw new Error('media object too large');
    return Buffer.from(bytes);
  }

  async putObject(key: string, body: Buffer, contentType: MediaContentType): Promise<void> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: body,
        ContentType: contentType,
        CacheControl: 'public, max-age=31536000, immutable',
      }),
    );
  }

  async deleteObject(key: string): Promise<void> {
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
  }

  publicUrl(key: string): string {
    return `${this.publicBaseUrl}/${key}`;
  }
}
