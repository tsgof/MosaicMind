import type { MarkdownBackdrop } from '../markdownBackdrop';
import { adjust, mix, type RGB } from './color';

export interface Thumbnail { width: number; height: number; pixels: Uint8ClampedArray; aspect: number }
interface Entry { refs: number; abort: AbortController; promise: Promise<Thumbnail>; thumbnail: Thumbnail | null }
// At most two idle thumbnails; active leases survive eviction. No full-size canvas,
// source Image or document-sized bitmap is retained after decode.
const cache = new Map<string, Entry>();
export function acquireThumbnail(source: string) {
  let entry = cache.get(source);
  if (!entry) {
    const abort = new AbortController();
    entry = { refs: 0, abort, promise: decode(source, abort.signal), thumbnail: null };
    const created = entry;
    void entry.promise.then(thumbnail => { created.thumbnail = thumbnail; }, () => { if (cache.get(source) === created) cache.delete(source); });
    cache.set(source, entry);
  }
  entry.refs++;
  const leased = entry;
  let released = false;
  return { promise: leased.promise, thumbnail: leased.thumbnail, release() {
    if (released) return; released = true; leased.refs--;
    if (!leased.refs && !leased.thumbnail) { leased.abort.abort(); if (cache.get(source) === leased) cache.delete(source); }
    for (const [key, candidate] of cache) if (!candidate.refs && cache.size > 2) { candidate.abort.abort(); cache.delete(key); }
  } };
}
async function decode(source: string, signal: AbortSignal): Promise<Thumbnail> {
  // Only the already authorized embedded product bitmap, never arbitrary URLs.
  if (!/^data:image\/(png|jpeg|webp);base64,/.test(source)) throw Error('Unsupported local bitmap');
  const image = new Image();
  const abort = () => { image.src = ''; };
  try {
    signal.addEventListener('abort', abort, { once: true });
    image.src = source; await image.decode(); signal.throwIfAborted();
    const scale = Math.min(1, 512 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale)); canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) throw Error('Canvas unavailable');
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return { width: canvas.width, height: canvas.height, aspect: image.naturalWidth / image.naturalHeight,
      pixels: context.getImageData(0, 0, canvas.width, canvas.height).data };
  } finally { signal.removeEventListener('abort', abort); image.src = ''; }
}
export interface Box { x: number; y: number; width: number; height: number }
/** CSS background positioning uses (container - image) * position, including
 * negative free space for cover; tile uses the product's exact 320px width. */
export function imagePlacement(host: Box, aspect: number, fit: MarkdownBackdrop['fit'], position: MarkdownBackdrop['position']) {
  const width = fit === 'tile' ? 320 : (fit === 'cover' ? Math.max(host.width, host.height * aspect) : Math.min(host.width, host.height * aspect));
  const height = width / aspect;
  const px = position === 'left' ? 0 : position === 'right' ? 1 : .5;
  const py = position === 'top' ? 0 : position === 'bottom' ? 1 : .5;
  return { x: (host.width - width) * px, y: (host.height - height) * py, width, height };
}
export function imageCoordinate(x: number, y: number, host: Box, aspect: number, fit: MarkdownBackdrop['fit'], position: MarkdownBackdrop['position']) {
  const image = imagePlacement(host, aspect, fit, position);
  let u = (x - image.x) / image.width, v = (y - image.y) / image.height;
  if (fit === 'tile') { u = (u % 1 + 1) % 1; v = (v % 1 + 1) % 1; }
  return u < 0 || v < 0 || u >= 1 || v >= 1 ? null : { u, v };
}
export function sampleRegion(image: Thumbnail, host: Box, region: Box, backdrop: MarkdownBackdrop, base: RGB): RGB[] {
  const result: RGB[] = [];
  // Include the blur neighbourhood; scroll does not alter the static background.
  for (let row = 0; row < 28; row++) for (let col = 0; col < 36; col++) {
    const x = Math.max(0, Math.min(host.width - .01, region.x - 48 + (col + .5) / 36 * (region.width + 96)));
    const y = Math.max(0, Math.min(host.height - .01, region.y - 48 + (row + .5) / 28 * (region.height + 96)));
    const uv = imageCoordinate(x, y, host, image.aspect, backdrop.fit, backdrop.position);
    let color = base;
    if (uv) {
      const offset = (Math.min(image.height - 1, Math.floor(uv.v * image.height)) * image.width + Math.min(image.width - 1, Math.floor(uv.u * image.width))) * 4;
      color = mix(base, [image.pixels[offset]!, image.pixels[offset + 1]!, image.pixels[offset + 2]!], image.pixels[offset + 3]! / 255);
    }
    result.push(adjust(color, backdrop.saturation, backdrop.brightness));
  }
  return result;
}
