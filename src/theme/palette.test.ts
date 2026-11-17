import { expect, it } from 'vitest';
import { Hct, argbFromHex } from '@material/material-color-utilities';
import { chooseImageSeed, createPalette, foregroundTargets, solveForeground } from './palette';
import { contrast, rgb } from '../editor/glass/color';

it('uses display pixels and deterministic neutral fallback without library blue', () => {
  for (const mode of ['light', 'dark'] as const) {
    expect(chooseImageSeed([255, 0, 0, 0], mode)).toEqual(chooseImageSeed([0, 0, 255, 0], mode));
    for (const n of [0, 100, 128, 255]) {
      const pixels = Array.from({ length: 16 }, () => [n, n, n, 255]).flat();
      const seed = chooseImageSeed(pixels, mode)!;
      expect(seed.effectiveC).toBe(0);
      expect(chooseImageSeed(pixels, mode)).toEqual(seed);
      const tokens = createPalette(seed, mode);
      expect(Hct.fromInt(argbFromHex(tokens.accent)).chroma).toBeLessThan(3);
    }
  }
  expect(chooseImageSeed([], 'light')).toBeNull();
});
it('uses the continuous chroma cap, with explicit theme taking precedence', () => {
  for (const pixels of [[130, 128, 128, 255], [255, 0, 0, 255], ...Array.from({ length: 25 }, (_, i) => [128 + i, 128, 128, 255])]) {
    const seed = chooseImageSeed(pixels, 'light')!;
    expect(seed.effectiveC).toBe(Math.min(seed.chroma, Math.max(0, seed.meanC - 4.5)));
    const explicit = chooseImageSeed(pixels, 'light', '#673ab7')!;
    expect(explicit.seed).toBe('#673ab7'); expect(explicit.effectiveC).toBe(explicit.chroma);
  }
});
it('protects real component surfaces and semantic status identities in both modes', () => {
  for (const mode of ['light', 'dark'] as const) for (const seedColor of ['#ff0000', '#00ff00', '#0000ff', '#777777']) {
    const t = createPalette(chooseImageSeed([], mode, seedColor)!, mode);
    for (const token of ['text', 'muted', 'accent', 'focus'] as const) for (const bg of ['bg', 'panel', 'surface', 'hover'] as const) {
      expect(contrast(rgb(t[token], [0, 0, 0]), rgb(t[bg], [0, 0, 0]))).toBeGreaterThanOrEqual(4.6);
    }
    expect(t.danger).not.toBe(t.accent); expect(t.warning).not.toBe(t.danger);
    expect(Object.keys(foregroundTargets(t, mode))).toContain('marker');
  }
});
it('preserves weighted samples, text/mark thresholds and finds a unified HCT foreground', () => {
  const bg = [[240, 240, 240], [240, 240, 240], [20, 20, 20]] as const;
  const result = solveForeground('#ff0000', 'body', bg);
  expect(result.total).toBe(3); expect(result.passed).toBeGreaterThanOrEqual(2);
  expect(solveForeground('#ff0000', 'body', bg)).toEqual(result);
  expect(solveForeground('#ff0000', 'marker', bg, .45, 'mark').threshold).toBe(3);
  expect(solveForeground('#ff0000', 'body', bg, 0).passed).toBe(0);
});
