import { expect, it } from 'vitest';
import { grainThumbnail } from './grain';

const width = 11, height = 9;
const pixels = Uint8ClampedArray.from({ length: width * height * 4 }, (_, i) => (i * 17 + Math.floor(i / 4) * 2) % 253);
const image = { width, height, pixels, aspect: width / height };

it.each([3, 5, 15] as const)('only copies a complete source pixel within the %i-wide kernel, including edges', kernel => {
  const output = grainThumbnail(image, kernel, false).pixels;
  const radius = (kernel - 1) / 2;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = (y * width + x) * 4;
    const candidates = [];
    for (let row = Math.max(0, y - radius); row <= Math.min(height - 1, y + radius); row++) {
      for (let col = Math.max(0, x - radius); col <= Math.min(width - 1, x + radius); col++) {
        const j = (row * width + col) * 4; candidates.push(pixels.slice(j, j + 4));
      }
    }
    expect(candidates).toContainEqual(output.slice(i, i + 4));
  }
  expect(output).not.toEqual(pixels);
  expect(grainThumbnail({ ...image }, kernel, false).pixels).toEqual(output);
});

it('gives each kernel a distinct texture and wraps a tiled image at its seams', () => {
  const a = grainThumbnail(image, 3, true).pixels, b = grainThumbnail(image, 5, true).pixels;
  expect(a).not.toEqual(b);
  expect(a).not.toEqual(grainThumbnail(image, 3, false).pixels);
  const single = { width: 1, height: 1, aspect: 1, pixels: new Uint8ClampedArray([13, 41, 62, 255]) };
  expect(grainThumbnail(single, 15, true).pixels).toEqual(single.pixels);
});
