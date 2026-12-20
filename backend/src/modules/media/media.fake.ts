import type { MediaContentType, MediaStorage, StoredObjectInfo, UploadSlot, UploadSlotRequest } from './media.storage.js';

/** In-memory MediaStorage for tests. `simulateUpload` plays the role of the browser POST. */
export class InMemoryMediaStorage implements MediaStorage {
  readonly objects = new Map<string, { body: Buffer; contentType: string }>();
  readonly slots: UploadSlotRequest[] = [];

  constructor(private readonly publicBaseUrl = 'https://media.test') {}

  createUploadSlot(request: UploadSlotRequest): Promise<UploadSlot> {
    this.slots.push(request);
    return Promise.resolve({
      url: `${this.publicBaseUrl}/upload`,
      fields: { key: request.key, 'Content-Type': request.contentType },
    });
  }

  simulateUpload(key: string, body: Buffer, contentType: string): void {
    this.objects.set(key, { body, contentType });
  }

  head(key: string): Promise<StoredObjectInfo | null> {
    const object = this.objects.get(key);
    return Promise.resolve(object === undefined ? null : { sizeBytes: object.body.byteLength, contentType: object.contentType });
  }

  getObject(key: string, maxBytes: number): Promise<Buffer> {
    const object = this.objects.get(key);
    if (object === undefined) return Promise.reject(new Error('media object not found'));
    if (object.body.byteLength > maxBytes) return Promise.reject(new Error('media object too large'));
    return Promise.resolve(object.body);
  }

  putObject(key: string, body: Buffer, contentType: MediaContentType): Promise<void> {
    this.objects.set(key, { body, contentType });
    return Promise.resolve();
  }

  deleteObject(key: string): Promise<void> {
    this.objects.delete(key);
    return Promise.resolve();
  }

  publicUrl(key: string): string {
    return `${this.publicBaseUrl}/media/${key}`;
  }
}
