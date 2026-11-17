import { expect, it } from 'vitest';
import { glassMaterial, contrast, mix, type RGB } from './color';
import { imageCoordinate, sampleRegion, type Thumbnail } from './imageSamples';
import { defaultBackdrop } from '../markdownBackdrop';

it('maps contain letterboxes, cover cropping, tile repetition and all five positions', () => {
  const host = { x: 0, y: 0, width: 800, height: 600 };
  expect(imageCoordinate(400, 50, host, 2, 'contain', 'center')).toBeNull();
  expect(imageCoordinate(400, 50, host, 2, 'contain', 'top')?.v).toBeCloseTo(.125);
  expect(imageCoordinate(0, 0, host, 2, 'cover', 'left')).toEqual({ u: 0, v: 0 });
  expect(imageCoordinate(0, 0, host, 2, 'cover', 'right')?.u).toBeCloseTo(1 / 3);
  expect(imageCoordinate(100, 100, host, .5, 'cover', 'bottom')?.v).toBeCloseTo(.6875);
  expect(imageCoordinate(10, 10, host, 1, 'tile', 'center')).toEqual(imageCoordinate(330, 330, host, 1, 'tile', 'center'));
});
it('composes transparent image and letterbox over the adjusted theme background', () => {
  const image: Thumbnail = { width: 1, height: 1, aspect: 2, pixels: new Uint8ClampedArray([255, 0, 0, 0]) };
  const box = { x: 0, y: 0, width: 600, height: 800 };
  const samples = sampleRegion(image, box, box, { ...defaultBackdrop, fit: 'contain', brightness: 50 }, [200, 100, 40]);
  expect(samples.every(c => c[0] === 100 && c[1] === 50 && c[2] === 20)).toBe(true);
});
it('solves contrast for light/dark and midtone custom foregrounds without changing them', () => {
  const samples: RGB[] = [[255, 255, 255], [0, 0, 0], [0, 255, 0], [255, 0, 255], [15, 60, 200]];
  for (const foreground of [[29, 41, 39], [237, 241, 242], [119, 119, 119], [230, 30, 90]] as RGB[]) {
    const material = glassMaterial(samples, foreground, [245, 247, 246]);
    expect(material.target).toBeGreaterThanOrEqual(4.5);
    for (const c of samples) expect(contrast(foreground, mix(c, material.tint, material.opacity))).toBeGreaterThanOrEqual(material.target);
    const fallback = glassMaterial([], foreground, [24, 35, 34]);
    expect(fallback.opacity).toBe(1); expect(fallback.blur).toBe(0);
    expect(contrast(foreground, fallback.tint)).toBeGreaterThanOrEqual(4.5);
  }
  expect(glassMaterial([[255, 255, 255]], [29, 41, 39], [245, 247, 246]).blur).toBe(0);
});
it('changes background detail at clarity boundaries while retaining contrast and fallback', () => {
  const samples: RGB[] = [[255, 255, 255], [0, 0, 0], [240, 30, 60]];
  const foreground: RGB = [29, 41, 39], theme: RGB = [245, 247, 246];
  const soft = glassMaterial(samples, foreground, theme, 0), sharp = glassMaterial(samples, foreground, theme, 100);
  expect(soft.blur).toBeGreaterThan(0); expect(soft.blur).toBeLessThanOrEqual(32); expect(sharp.blur).toBe(0);
  expect(sharp.opacity).toBe(soft.opacity); expect(sharp.tint).toEqual(soft.tint);
  for (const c of samples) expect(contrast(foreground, mix(c, sharp.tint, sharp.opacity))).toBeGreaterThanOrEqual(4.5);
  expect(glassMaterial([], foreground, theme, 100)).toMatchObject({ opacity: 1, blur: 0 });
});
