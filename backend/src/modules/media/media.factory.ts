import type { Config } from '../../infrastructure/config.js';
import { S3MediaStorage } from './media.s3.js';
import type { MediaStorage } from './media.storage.js';

/** Null when MEDIA_BUCKET is unset: the image routes then answer 503 and products expose `images: []`. */
export function createMediaStorage(config: Pick<Config, 'MEDIA_BUCKET' | 'MEDIA_PUBLIC_BASE_URL' | 'AWS_REGION'>): MediaStorage | null {
  if (config.MEDIA_BUCKET === undefined || config.MEDIA_PUBLIC_BASE_URL === undefined) return null;
  return new S3MediaStorage({ bucket: config.MEDIA_BUCKET, publicBaseUrl: config.MEDIA_PUBLIC_BASE_URL, region: config.AWS_REGION });
}
