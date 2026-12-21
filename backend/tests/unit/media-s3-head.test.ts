import { HeadObjectCommand, type S3Client } from '@aws-sdk/client-s3';
import { describe, expect, it } from 'vitest';
import { S3MediaStorage } from '../../src/modules/media/media.s3.js';

function storageRejecting(status: number, name: string): S3MediaStorage {
  const client = {
    send: (command: unknown) => {
      if (!(command instanceof HeadObjectCommand)) throw new Error('unexpected command');
      return Promise.reject(Object.assign(new Error(name), { name, $metadata: { httpStatusCode: status } }));
    },
  } as unknown as S3Client;
  return new S3MediaStorage({ bucket: 'b', publicBaseUrl: 'https://cdn.example', client });
}

describe('S3MediaStorage.head', () => {
  it('treats 404 as a missing object', async () => {
    await expect(storageRejecting(404, 'NotFound').head('uploads/x')).resolves.toBeNull();
  });
  it('treats 403 (no s3:ListBucket) as a missing object', async () => {
    await expect(storageRejecting(403, 'Forbidden').head('uploads/x')).resolves.toBeNull();
  });
  it('rethrows other errors', async () => {
    await expect(storageRejecting(500, 'InternalError').head('uploads/x')).rejects.toThrow('InternalError');
  });
});
