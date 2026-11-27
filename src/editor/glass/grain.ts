import type { Thumbnail } from './imageSamples';
import type { GrainKernel } from '../markdownReadingEnhancement';

const textures = new WeakMap<Thumbnail, Map<string, Thumbnail>>();
const urls = new WeakMap<Thumbnail, string>();

/** Stable one-tap filter in image coordinates; no channel mixing or frame seed. */
export function grainThumbnail(image: Thumbnail, kernel: GrainKernel, tile: boolean): Thumbnail {
  let entries = textures.get(image);
  if (!entries) { entries = new Map(); textures.set(image, entries); }
  const key = kernel + ':' + tile, existing = entries.get(key);
  if (existing) return existing;
  const { width, height } = image, radius = (kernel - 1) / 2;
  const pixels = new Uint8ClampedArray(image.pixels.length);
  let seed = 65277;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5;
    const left = tile ? x - radius : Math.max(0, x - radius), top = tile ? y - radius : Math.max(0, y - radius);
    const span = tile ? kernel : Math.min(width - 1, x + radius) - left + 1;
    const rows = tile ? kernel : Math.min(height - 1, y + radius) - top + 1;
    const tap = Math.floor((seed >>> 0) / 4294967296 * span * rows);
    const sx = ((left + tap % span) % width + width) % width;
    const sy = ((top + Math.floor(tap / span)) % height + height) % height;
    const to = (y * width + x) * 4, from = (sy * width + sx) * 4;
    for (let channel = 0; channel < 4; channel++) pixels[to + channel] = image.pixels[from + channel]!;
  }
  const result = { ...image, pixels }; entries.set(key, result);
  return result;
}

export function grainUrl(image: Thumbnail) {
  const existing = urls.get(image); if (existing) return existing;
  const canvas = document.createElement('canvas'); canvas.width = image.width; canvas.height = image.height;
  const context = canvas.getContext('2d'); if (!context) return null;
  try {
    context.putImageData(new ImageData(new Uint8ClampedArray(image.pixels), image.width, image.height), 0, 0);
    const url = canvas.toDataURL('image/png');
    if (url === 'data:,') return null;
    urls.set(image, url); return url;
  } catch { return null; }
}
