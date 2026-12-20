import type { ProductImageDto } from '../schemas/api';
import { readApiConfig } from './config';
// Only https URLs under <API origin>/media/ are displayable; anything else is dropped.
export function safeImageUrls(images: readonly ProductImageDto[], baseURL?: string): string[] {
  let origin: string;
  try { origin = new URL(baseURL ?? readApiConfig().baseURL).origin; } catch { return []; }
  if (!origin.startsWith('https://')) return [];
  const urls: string[] = [];
  for (const image of images) {
    try {
      const url = new URL(image.url);
      if (url.protocol === 'https:' && url.origin === origin && url.pathname.startsWith('/media/')
        && !url.username && !url.password && !url.pathname.includes('..')) urls.push(url.href);
    } catch { /* ignore malformed URL */ }
  }
  return urls;
}
