import { Blend, DynamicScheme, Hct, QuantizerMap, Score, SchemeTonalSpot, TonalPalette, argbFromHex, argbFromRgb, hexFromArgb } from '@material/material-color-utilities';
import { contrast, mix, rgb, type RGB } from '../editor/glass/color';

export const colorAlgorithm = 'image-theme-u4-h4/1' as const;
export type ColorMode = 'light' | 'dark';
export type Tokens = Record<'bg' | 'panel' | 'surface' | 'text' | 'muted' | 'border' | 'border-strong' | 'accent' | 'accent-text' | 'accent-soft' | 'focus' | 'hover' | 'danger' | 'warning' | 'ai', string>;
export const modeBase = { light: '#f6f8f7', dark: '#121416' } as const;
export const toneColor = (h: number, c: number, t: number) => hexFromArgb(Hct.from(h, c, t).toInt());
const ratio = (a: string, b: string) => contrast(rgb(a, [0, 0, 0]), rgb(b, [0, 0, 0]));

/** Input is the fixed 64×48 whole-image canvas readback, never a viewport crop. */
export function chooseImageSeed(rgba: ArrayLike<number>, mode: ColorMode, theme: string | null = null) {
  if (theme !== null && !/^#[\da-f]{6}$/i.test(theme)) throw Error('主题种子必须为六位 HEX');
  const pixels: number[] = [], base = rgb(modeBase[mode], [0, 0, 0]);
  for (let i = 0; i + 3 < rgba.length; i += 4) {
    const p = mix(base, [rgba[i]!, rgba[i + 1]!, rgba[i + 2]!], rgba[i + 3]! / 255).map(Math.round);
    pixels.push(argbFromRgb(p[0]!, p[1]!, p[2]!));
  }
  if (!pixels.length && !theme) return null;
  const histogram = QuantizerMap.quantize(pixels);
  const dominant = [...histogram].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0];
  const ranked = dominant === undefined ? [] : Score.score(histogram, { desired: 4, fallbackColorARGB: dominant });
  const seed = theme ? argbFromHex(theme) : ranked[0]!;
  const source = Hct.fromInt(seed);
  const meanC = pixels.length ? [...histogram].reduce((sum, [c, n]) => sum + Hct.fromInt(c).chroma * n, 0) / pixels.length : 0;
  return { seed: hexFromArgb(seed), hue: source.hue, chroma: source.chroma, meanC,
    effectiveC: theme ? source.chroma : Math.min(source.chroma, Math.max(0, meanC - 4.5)),
    source: theme ? 'theme' as const : 'image' as const };
}
export type Seed = NonNullable<ReturnType<typeof chooseImageSeed>>;

export function createPalette(seed: Seed, mode: ColorMode): Tokens {
  const dark = mode === 'dark', h = seed.hue, c = seed.effectiveC;
  const spot = new SchemeTonalSpot(Hct.fromInt(argbFromHex(seed.seed)), dark, 0, '2021');
  const scheme = new DynamicScheme({ sourceColorHct: spot.sourceColorHct, variant: spot.variant, contrastLevel: 0, isDark: dark, specVersion: '2021',
    primaryPalette: TonalPalette.fromHueAndChroma(h, Math.min(36, c)), secondaryPalette: TonalPalette.fromHueAndChroma(h, Math.min(16, c * .6)),
    neutralPalette: TonalPalette.fromHueAndChroma(h, Math.min(6, c * .25)), neutralVariantPalette: TonalPalette.fromHueAndChroma(h, Math.min(8, c / 3)),
    tertiaryPalette: spot.tertiaryPalette, errorPalette: spot.errorPalette });
  const t: Tokens = { bg: hexFromArgb(scheme.surface), panel: hexFromArgb(scheme.surfaceContainerLow), surface: hexFromArgb(scheme.surfaceContainerHigh),
    text: hexFromArgb(scheme.onSurface), muted: hexFromArgb(scheme.onSurfaceVariant), border: hexFromArgb(scheme.outlineVariant),
    'border-strong': toneColor(h, Math.min(8, c * .3), dark ? 58 : 48), accent: hexFromArgb(scheme.primary),
    'accent-text': '', 'accent-soft': '', focus: hexFromArgb(scheme.primary), hover: toneColor(h, Math.min(10, c * .3), dark ? 22 : 91),
    danger: dark ? '#e37b7b' : '#ad333d', warning: dark ? '#d5a65c' : '#9a6714', ai: dark ? '#78a6db' : '#3477b8' };
  const guard = (value: string, backgrounds: string[], target: number) => {
    const v = Hct.fromInt(argbFromHex(value));
    for (let i = 0; i <= 100; i++) {
      const next = i === 0 ? value : toneColor(v.hue, v.chroma, Math.max(0, Math.min(100, v.tone + (dark ? i : -i))));
      if (backgrounds.every(bg => ratio(next, bg) >= target)) return next;
    }
    return dark ? '#ffffff' : '#000000';
  };
  const surfaces = [t.bg, t.panel, t.surface, t.hover];
  for (const key of ['text', 'muted', 'accent', 'focus'] as const) t[key] = guard(t[key], surfaces, 4.6);
  t['border-strong'] = guard(t['border-strong'], surfaces.slice(0, 3), 3.05);
  for (const key of ['danger', 'warning', 'ai'] as const) t[key] = guard(hexFromArgb(Blend.harmonize(argbFromHex(t[key]), argbFromHex(seed.seed))), surfaces, 4.6);
  t['accent-text'] = ratio(t.accent, '#ffffff') >= ratio(t.accent, '#111111') ? '#ffffff' : '#111111';
  t['accent-soft'] = t.hover;
  return t;
}

/** Renderer-only roles; keep the public v1 token report unchanged. */
export function navigationRailPalette(t: Tokens) {
  const accent = Hct.fromInt(argbFromHex(t.accent));
  const chroma = Math.min(32, accent.chroma);
  const [r, g, b] = mix(rgb(t.surface, [0, 0, 0]), rgb(t.accent, [0, 0, 0]), .25);
  return {
    'quick-rail-tint': `rgb(${r} ${g} ${b})`,
    'quick-rail-icon': t.accent,
    'quick-rail-light-ink': toneColor(accent.hue, chroma, 16),
    'quick-rail-dark-ink': toneColor(accent.hue, chroma, 94),
  };
}

export function foregroundTargets(t: Tokens, mode: ColorMode) {
  const dark = mode === 'dark', source = Hct.fromInt(argbFromHex(t.accent)), h = source.hue, c = source.chroma;
  const status = (color: string, cap: number) => { const v = Hct.fromInt(argbFromHex(color)); return toneColor(v.hue, Math.min(cap, v.chroma), dark ? 80 : 35); };
  return { body: toneColor(h, Math.min(6, c * .2), dark ? 90 : 15), secondary: toneColor(h, Math.min(8, c * .3), dark ? 76 : 35),
    heading: t.accent, link: t.accent, code: t.accent, marker: t.accent, rule: t['border-strong'],
    emphasis: toneColor(h, Math.min(18, c * .7), dark ? 85 : 30), quote: toneColor(h, Math.min(12, c * .5), dark ? 78 : 32),
    keyword: t.ai, string: t.accent, number: t.warning, info: status(t.ai, 30), warning: status(t.warning, 35), danger: status(t.danger, 45),
    success: toneColor(145, Math.min(26, Math.max(12, c * .6)), dark ? 80 : 35), important: toneColor(310, Math.min(30, Math.max(12, c * .6)), dark ? 80 : 35) };
}
export type ForegroundRole = keyof ReturnType<typeof foregroundTargets>;

/** Weighted H4 search: identical role/material/opacity/class shares this result. */
export function solveForeground(color: string, role: ForegroundRole, backgrounds: readonly RGB[], opacity = 1, kind: 'text' | 'mark' = 'text') {
  const source = Hct.fromInt(argbFromHex(color)), threshold = kind === 'text' ? 4.5 : 3;
  const min = role === 'body' || role === 'secondary' ? 8 : 22, max = min === 8 ? 95 : 88;
  const counts = new Map<string, { bg: RGB; n: number }>();
  for (const bg of backgrounds) { const key = bg.join(','), old = counts.get(key); if (old) old.n++; else counts.set(key, { bg, n: 1 }); }
  let best = { tone: source.tone, color, passed: -1, delta: Infinity };
  const evaluate = (tone: number, candidate: string) => {
    const fg = rgb(candidate, [0, 0, 0]); let passed = 0;
    for (const { bg, n } of counts.values()) if (contrast(mix(bg, fg, opacity), bg) >= threshold) passed += n;
    const delta = Math.abs(tone - source.tone);
    if (passed > best.passed || passed === best.passed && delta < best.delta) best = { tone, color: candidate, passed, delta };
  };
  evaluate(source.tone, color);
  for (let tone = min; tone <= max; tone++) evaluate(tone, toneColor(source.hue, source.chroma, tone));
  const center = best.tone;
  for (let tone = Math.max(min, center - 1); tone <= Math.min(max, center + 1); tone += .25) evaluate(tone, toneColor(source.hue, source.chroma, tone));
  return { color: best.color, tone: best.tone, passed: best.passed, total: backgrounds.length, threshold };
}
