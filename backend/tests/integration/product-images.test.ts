import request from 'supertest';
import sharp from 'sharp';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Category } from '../../src/generated/prisma/client.js';
import { InMemoryMediaStorage } from '../../src/modules/media/media.fake.js';
import { publicKey, uploadKey, type UploadSlot, type UploadSlotRequest } from '../../src/modules/media/media.storage.js';
import { neutralError, OWN_PRODUCT_DTO_KEYS, PRODUCT_DTO_KEYS, productBody, signIn, UNKNOWN_ID, type Member } from '../helpers/products.js';
import { buildTestApp } from '../helpers/testApp.js';
import { createCategory, createTestPrisma, truncateAll } from '../helpers/testDb.js';

const prisma = createTestPrisma();
const media = new InMemoryMediaStorage('https://cdn.test');
const { app } = buildTestApp({ prisma, media, env: { MEDIA_MAX_BYTES: '1000000' } });
const disabled = buildTestApp({ prisma, media: null }).app;

let category: Category;
let owner: Member;
let other: Member;
let productId: string;

async function jpegWithExif(width: number, height: number): Promise<Buffer> {
  return sharp({ create: { width, height, channels: 3, background: '#c33' } })
    .withExif({ IFD0: { Copyright: 'secret-copyright' } })
    .jpeg()
    .toBuffer();
}

function uploadUrl(id: string, body: unknown, member: Member = owner, target = app) {
  return request(target).post(`/api/v1/products/${id}/images/upload-url`).set(member.auth).send(body as object);
}
function confirm(id: string, imageId: string, member: Member = owner) {
  return request(app).post(`/api/v1/products/${id}/images/${imageId}/confirm`).set(member.auth).send({});
}
async function slot(contentType = 'image/jpeg', id = productId): Promise<string> {
  const res = await uploadUrl(id, { contentType, sizeBytes: 1000 });
  expect(res.status).toBe(201);
  return res.body.imageId as string;
}
async function uploaded(body: Buffer, contentType = 'image/jpeg'): Promise<string> {
  const imageId = await slot(contentType);
  media.simulateUpload(uploadKey(productId, imageId), body, contentType);
  return imageId;
}

beforeAll(async () => {
  await prisma.$connect();
});
beforeEach(async () => {
  await truncateAll(prisma);
  media.objects.clear();
  category = await createCategory(prisma);
  owner = await signIn(app, 'Owner');
  other = await signIn(app, 'Other');
  const created = await request(app).post('/api/v1/products').set(owner.auth).send(productBody(category.id));
  productId = created.body.id as string;
});
afterAll(async () => {
  await truncateAll(prisma);
  await prisma.$disconnect();
});

describe('product pictures', () => {
  it('issues a presigned upload for the owner only and never echoes a key', async () => {
    const res = await uploadUrl(productId, { contentType: 'image/png', sizeBytes: 1000 });
    expect(res.status).toBe(201);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(Object.keys(res.body).sort()).toEqual(['expiresInSeconds', 'imageId', 'upload']);
    expect(res.body.expiresInSeconds).toBeLessThanOrEqual(300);
    expect(media.slots.at(-1)).toMatchObject({
      key: uploadKey(productId, res.body.imageId as string),
      contentType: 'image/png',
      maxBytes: 1_000_000,
    });
    const row = await prisma.productImage.findUniqueOrThrow({ where: { id: res.body.imageId as string } });
    expect(row.status).toBe('PENDING');
    expect(row.storageKey).toBe(publicKey(productId, row.id));
  });

  it('answers 404 to another user, an unknown product and a removed product', async () => {
    expect((await uploadUrl(productId, { contentType: 'image/png', sizeBytes: 10 }, other)).status).toBe(404);
    expect((await uploadUrl(UNKNOWN_ID, { contentType: 'image/png', sizeBytes: 10 })).status).toBe(404);
    await request(app).delete(`/api/v1/products/${productId}`).set(owner.auth);
    expect((await uploadUrl(productId, { contentType: 'image/png', sizeBytes: 10 })).status).toBe(404);
  });

  it('requires a session and a strict valid body', async () => {
    const anon = await request(app).post(`/api/v1/products/${productId}/images/upload-url`).send({});
    expect(anon.status).toBe(401);
    for (const body of [
      { contentType: 'image/gif', sizeBytes: 10 },
      { contentType: 'image/png', sizeBytes: 1_000_001 },
      { contentType: 'image/png', sizeBytes: 0 },
      { contentType: 'image/png', sizeBytes: 10, key: 'x' },
      { contentType: 'image/png' },
    ]) {
      const res = await uploadUrl(productId, body);
      expect(res.status, JSON.stringify(body)).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    }
  });

  it('confirms: re-encodes to a small WebP without metadata and deletes the raw upload', async () => {
    const raw = await jpegWithExif(3000, 2000);
    expect(raw.includes('secret-copyright')).toBe(true);
    const imageId = await uploaded(raw);
    const res = await confirm(productId, imageId);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      id: imageId,
      url: `https://cdn.test/media/${productId}/${imageId}.webp`,
      width: 1600,
      height: 1067,
    });
    expect(media.objects.has(uploadKey(productId, imageId))).toBe(false);
    const stored = media.objects.get(publicKey(productId, imageId));
    expect(stored?.contentType).toBe('image/webp');
    const meta = await sharp(stored?.body).metadata();
    expect(meta.format).toBe('webp');
    expect(meta.exif).toBeUndefined();
    expect(stored?.body.includes('secret-copyright')).toBe(false);
    // Idempotent.
    const again = await confirm(productId, imageId);
    expect(again.status).toBe(200);
    expect(again.body).toEqual(res.body);
  });

  it('shows READY pictures only, in the public and the owner DTO', async () => {
    const ready = await uploaded(await jpegWithExif(100, 80));
    await confirm(productId, ready);
    await slot(); // pending: hidden
    const pub = await request(app).get(`/api/v1/products/${productId}`);
    expect(pub.body.images).toEqual([
      { id: ready, url: `https://cdn.test/media/${productId}/${ready}.webp`, width: 100, height: 80 },
    ]);
    const mine = await request(app).get('/api/v1/users/me/products').set(owner.auth);
    expect(mine.body.items[0].images).toHaveLength(1);
    await request(app).delete(`/api/v1/products/${productId}`).set(owner.auth);
    const removed = await request(app).get('/api/v1/users/me/products').query({ status: 'REMOVED' }).set(owner.auth);
    expect(removed.body.items[0].images).toEqual([]);
  });

  it('rejects non-images, other formats and oversized pixel counts with a neutral 400 and deletes the upload', async () => {
    const gif = await sharp({ create: { width: 10, height: 10, channels: 3, background: '#fff' } }).gif().toBuffer();
    const huge = await sharp({ create: { width: 7000, height: 7000, channels: 3, background: '#fff' } }).png().toBuffer();
    for (const body of [Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'), Buffer.from('not an image'), gif, huge]) {
      const imageId = await uploaded(body, 'image/png');
      const res = await confirm(productId, imageId);
      expect(res.status).toBe(400);
      expect(neutralError(res)).toEqual({
        code: 'VALIDATION_ERROR',
        message: 'The request is invalid.',
        details: [{ location: 'params', path: 'imageId', code: 'invalid_value', message: 'Invalid value.' }],
      });
      expect(media.objects.has(uploadKey(productId, imageId))).toBe(false);
      expect(await prisma.productImage.count({ where: { id: imageId } })).toBe(0);
    }
  });

  it('rejects a confirm without an uploaded object', async () => {
    const imageId = await slot();
    expect((await confirm(productId, imageId)).status).toBe(400);
  });

  it('is owner-only for confirm and delete (404 otherwise)', async () => {
    const imageId = await uploaded(await jpegWithExif(50, 50));
    expect((await confirm(productId, imageId, other)).status).toBe(404);
    expect((await confirm(productId, UNKNOWN_ID)).status).toBe(404);
    const del = await request(app).delete(`/api/v1/products/${productId}/images/${imageId}`).set(other.auth);
    expect(del.status).toBe(404);
  });

  it('deletes the stored objects and the row', async () => {
    const imageId = await uploaded(await jpegWithExif(50, 50));
    await confirm(productId, imageId);
    const del = await request(app).delete(`/api/v1/products/${productId}/images/${imageId}`).set(owner.auth);
    expect(del.status).toBe(204);
    expect(media.objects.size).toBe(0);
    expect(await prisma.productImage.count()).toBe(0);
    const again = await request(app).delete(`/api/v1/products/${productId}/images/${imageId}`).set(owner.auth);
    expect(again.status).toBe(404);
  });

  it('allows at most 5 pictures per product, also under concurrent requests', async () => {
    const results = await Promise.all(
      Array.from({ length: 8 }, () => uploadUrl(productId, { contentType: 'image/webp', sizeBytes: 100 })),
    );
    expect(results.filter((res) => res.status === 201)).toHaveLength(5);
    expect(results.filter((res) => res.status === 409)).toHaveLength(3);
    expect(await prisma.productImage.count()).toBe(5);
  });

  it('answers 503 on the three routes and exposes no images when storage is not configured', async () => {
    const id = UNKNOWN_ID;
    expect((await uploadUrl(productId, { contentType: 'image/png', sizeBytes: 10 }, owner, disabled)).status).toBe(503);
    const c = await request(disabled).post(`/api/v1/products/${productId}/images/${id}/confirm`).set(owner.auth).send({});
    expect(c.status).toBe(503);
    expect(c.body.error.code).toBe('SERVICE_UNAVAILABLE');
    const d = await request(disabled).delete(`/api/v1/products/${productId}/images/${id}`).set(owner.auth);
    expect(d.status).toBe(503);
    const pub = await request(disabled).get(`/api/v1/products/${productId}`);
    expect(pub.body.images).toEqual([]);
  });
});

describe('product pictures: hardening', () => {
  it('requires a session on confirm and delete', async () => {
    const imageId = await uploaded(await jpegWithExif(20, 20));
    const c = await request(app).post(`/api/v1/products/${productId}/images/${imageId}/confirm`).send({});
    expect(c.status).toBe(401);
    const d = await request(app).delete(`/api/v1/products/${productId}/images/${imageId}`);
    expect(d.status).toBe(401);
    expect(media.objects.has(uploadKey(productId, imageId))).toBe(true);
  });

  it('rejects HTML and script payloads declared as an image, and strips a payload appended to a real image', async () => {
    for (const body of [
      Buffer.from('<!doctype html><html><script>alert(1)</script></html>'),
      Buffer.from('GIF89a<script>alert(1)</script>'),
    ]) {
      const imageId = await uploaded(body, 'image/png');
      expect((await confirm(productId, imageId)).status).toBe(400);
      expect(media.objects.has(uploadKey(productId, imageId))).toBe(false);
    }
    const png = await sharp({ create: { width: 30, height: 30, channels: 3, background: '#0a0' } }).png().toBuffer();
    const polyglot = Buffer.concat([png, Buffer.from('<script>alert("polyglot-marker")</script>')]);
    const imageId = await uploaded(polyglot, 'image/png');
    const res = await confirm(productId, imageId);
    expect(res.status).toBe(200);
    const stored = media.objects.get(publicKey(productId, imageId));
    expect(stored?.contentType).toBe('image/webp');
    expect(stored?.body.includes('polyglot-marker')).toBe(false);
    expect(stored?.body.subarray(0, 4).toString()).toBe('RIFF');
  });

  it('judges the real format, not the declared type or extension', async () => {
    const png = await sharp({ create: { width: 30, height: 20, channels: 3, background: '#00f' } }).png().toBuffer();
    const imageId = await uploaded(png, 'image/jpeg');
    const res = await confirm(productId, imageId);
    expect(res.status).toBe(200);
    expect(media.objects.get(publicKey(productId, imageId))?.contentType).toBe('image/webp');
  });

  it('removes EXIF, GPS and orientation from the output and applies the rotation', async () => {
    const raw = await sharp({ create: { width: 200, height: 100, channels: 3, background: '#33c' } })
      .withExif({
        IFD0: { Copyright: 'secret-copyright', ImageDescription: 'secret-description' },
        IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '48/1 51/1 30/1', GPSLongitudeRef: 'E', GPSLongitude: '2/1 21/1 7/1' },
      })
      .withMetadata({ orientation: 6 })
      .jpeg()
      .toBuffer();
    const before = await sharp(raw).metadata();
    expect(before.exif).toBeDefined();
    const imageId = await uploaded(raw);
    const res = await confirm(productId, imageId);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ width: 100, height: 200 });
    const out = media.objects.get(publicKey(productId, imageId))?.body;
    const meta = await sharp(out).metadata();
    expect(meta.exif).toBeUndefined();
    expect(meta.icc).toBeUndefined();
    expect(meta.xmp).toBeUndefined();
    expect(meta.orientation).toBeUndefined();
    for (const marker of ['secret-copyright', 'secret-description', 'GPS', 'Exif']) {
      expect(out?.includes(marker), marker).toBe(false);
    }
  });

  it('rejects an uploaded object above the byte limit even when the slot was valid', async () => {
    const imageId = await slot('image/png');
    media.simulateUpload(uploadKey(productId, imageId), Buffer.alloc(1_000_001, 1), 'image/png');
    expect((await confirm(productId, imageId)).status).toBe(400);
    expect(media.objects.size).toBe(0);
    expect(await prisma.productImage.count()).toBe(0);
  });

  it('counts READY pictures in the limit of 5 and frees a slot on delete', async () => {
    const ids: string[] = [];
    for (let i = 0; i < 5; i += 1) {
      const imageId = await uploaded(await jpegWithExif(20 + i, 20));
      expect((await confirm(productId, imageId)).status).toBe(200);
      ids.push(imageId);
    }
    const sixth = await uploadUrl(productId, { contentType: 'image/png', sizeBytes: 10 });
    expect(sixth.status).toBe(409);
    expect(sixth.body.error.code).toBe('CONFLICT');
    await request(app).delete(`/api/v1/products/${productId}/images/${ids[0]}`).set(owner.auth);
    expect((await uploadUrl(productId, { contentType: 'image/png', sizeBytes: 10 })).status).toBe(201);
    const pub = await request(app).get(`/api/v1/products/${productId}`);
    expect(pub.body.images.map((image: { id: string }) => image.id)).toEqual(ids.slice(1));
  });

  it('keeps the picture DTO to id, url, width and height, in the listing and the detail', async () => {
    const imageId = await uploaded(await jpegWithExif(64, 48));
    await confirm(productId, imageId);
    const detail = await request(app).get(`/api/v1/products/${productId}`);
    expect(Object.keys(detail.body).sort()).toEqual([...PRODUCT_DTO_KEYS].sort());
    expect(Object.keys(detail.body.images[0] as object).sort()).toEqual(['height', 'id', 'url', 'width']);
    const list = await request(app).get('/api/v1/products');
    expect(list.body.items[0].images).toEqual(detail.body.images);
    const mine = await request(app).get('/api/v1/users/me/products').set(owner.auth);
    expect(Object.keys(mine.body.items[0] as object).sort()).toEqual([...OWN_PRODUCT_DTO_KEYS].sort());
    expect(JSON.stringify(detail.body)).not.toMatch(/storageKey|uploads\/|sizeBytes|contentType/);
  });

  it('answers 404 on confirm and delete once the product is removed', async () => {
    const imageId = await uploaded(await jpegWithExif(20, 20));
    await request(app).delete(`/api/v1/products/${productId}`).set(owner.auth);
    expect((await confirm(productId, imageId)).status).toBe(404);
    const d = await request(app).delete(`/api/v1/products/${productId}/images/${imageId}`).set(owner.auth);
    expect(d.status).toBe(404);
  });
});

describe('product pictures: logs', () => {
  class SigningStorage extends InMemoryMediaStorage {
    override createUploadSlot(request: UploadSlotRequest): Promise<UploadSlot> {
      this.slots.push(request);
      return Promise.resolve({
        url: 'https://bucket.s3.eu-north-1.amazonaws.com/',
        fields: {
          key: request.key,
          'Content-Type': request.contentType,
          Policy: 'policy-marker-9f3a',
          'X-Amz-Signature': 'signature-marker-71bd',
          'X-Amz-Credential': 'credential-marker-55c0',
        },
      });
    }
  }

  it('never logs presigned fields, signatures, storage keys or the upload URL', async () => {
    const signing = new SigningStorage('https://cdn.test');
    const logged = buildTestApp({ prisma, media: signing, captureLogs: true });
    const raw = await jpegWithExif(40, 40);
    const res = await request(logged.app)
      .post(`/api/v1/products/${productId}/images/upload-url`)
      .set(owner.auth)
      .send({ contentType: 'image/jpeg', sizeBytes: 1000 });
    expect(res.status).toBe(201);
    expect(JSON.stringify(res.body)).toContain('signature-marker-71bd');
    const imageId = res.body.imageId as string;
    signing.simulateUpload(uploadKey(productId, imageId), raw, 'image/jpeg');
    expect((await request(logged.app).post(`/api/v1/products/${productId}/images/${imageId}/confirm`).set(owner.auth).send({})).status).toBe(200);
    const bad = await request(logged.app)
      .post(`/api/v1/products/${productId}/images/${(await request(logged.app).post(`/api/v1/products/${productId}/images/upload-url`).set(owner.auth).send({ contentType: 'image/png', sizeBytes: 10 })).body.imageId as string}/confirm`)
      .set(owner.auth)
      .send({});
    expect(bad.status).toBe(400);
    const text = logged.logs();
    expect(text.length).toBeGreaterThan(0);
    for (const secret of [
      'policy-marker-9f3a',
      'signature-marker-71bd',
      'credential-marker-55c0',
      'X-Amz',
      'amazonaws.com',
      'uploads/',
      'secret-copyright',
      String(owner.auth.Authorization).slice(7),
    ]) {
      expect(text.includes(secret), secret).toBe(false);
    }
  });
});