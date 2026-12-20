import sharp from 'sharp';

/**
 * Image validation and re-encoding. The output is always a new WebP built from decoded
 * pixels, so EXIF, GPS, ICC and any other metadata or trailing payload of the upload never
 * reach the public bucket.
 */
export const MAX_INPUT_PIXELS = 40_000_000;
export const MAX_OUTPUT_SIDE = 1600;
const WEBP_QUALITY = 80;
const ACCEPTED_FORMATS: readonly string[] = ['jpeg', 'png', 'webp'];
/** Concurrent decodes: bounds CPU and memory (a 40 MP image decodes to about 160 MB). */
const MAX_CONCURRENT = 2;

// Libvips' operation cache only keeps pixels of untrusted images alive.
sharp.cache(false);

export interface ProcessedImage {
  body: Buffer;
  width: number;
  height: number;
}

export class InvalidImageError extends Error {
  constructor() {
    super('invalid image');
    this.name = 'InvalidImageError';
  }
}

let running = 0;
const waiting: (() => void)[] = [];

async function acquire(): Promise<void> {
  if (running < MAX_CONCURRENT) {
    running += 1;
    return;
  }
  await new Promise<void>((resolve) => waiting.push(resolve));
}

function release(): void {
  const next = waiting.shift();
  if (next === undefined) running -= 1;
  else next();
}

/** PNG animation (APNG) is announced by an `acTL` chunk before the image data. */
function isAnimatedPng(input: Buffer): boolean {
  const idat = input.indexOf('IDAT');
  return input.subarray(0, idat === -1 ? input.length : idat).includes('acTL');
}

/** Throws InvalidImageError for anything that is not one still JPEG, PNG or WebP image. */
export async function processImage(input: Buffer): Promise<ProcessedImage> {
  await acquire();
  try {
    const source = sharp(input, { limitInputPixels: MAX_INPUT_PIXELS, failOn: 'error' });
    const meta = await source.metadata();
    if (meta.format === undefined || !ACCEPTED_FORMATS.includes(meta.format)) throw new InvalidImageError();
    if ((meta.pages ?? 1) > 1 || (meta.format === 'png' && isAnimatedPng(input))) throw new InvalidImageError();
    const { data, info } = await source
      .rotate()
      .resize({ width: MAX_OUTPUT_SIDE, height: MAX_OUTPUT_SIDE, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: WEBP_QUALITY })
      .toBuffer({ resolveWithObject: true });
    return { body: data, width: info.width, height: info.height };
  } catch (error) {
    if (error instanceof InvalidImageError) throw error;
    // Corrupt data, too many pixels, unsupported variant: one neutral outcome.
    throw new InvalidImageError();
  } finally {
    release();
  }
}
