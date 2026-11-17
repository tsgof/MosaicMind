export type RGB = readonly [number, number, number];
export const mix = (a: RGB, b: RGB, amount: number): RGB => a.map((v, i) => v * (1 - amount) + b[i]! * amount) as unknown as RGB;
export function rgb(value: string, fallback: RGB): RGB {
  const hex = /^#([\da-f]{6})$/i.exec(value.trim());
  if (hex) return [0, 2, 4].map(i => parseInt(hex[1]!.slice(i, i + 2), 16)) as unknown as RGB;
  const parts = value.match(/^rgba?\(\s*([\d.]+)[, ]+([\d.]+)[, ]+([\d.]+)/);
  return parts ? [Number(parts[1]), Number(parts[2]), Number(parts[3])] : fallback;
}
export function luminance(color: RGB) {
  return color.reduce((sum, v, i) => { const c = Math.max(0, Math.min(255, v)) / 255;
    return sum + (c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4) * [.2126, .7152, .0722][i]!; }, 0);
}
export function contrast(a: RGB, b: RGB) {
  const x = luminance(a), y = luminance(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05);
}
/** CSS saturate() matrix followed by brightness(); clamp between CSS filters. */
export function adjust(color: RGB, saturation: number, brightness: number): RGB {
  const s = saturation / 100, b = brightness / 100, [r, g, blue] = color;
  return [(.213 + .787 * s) * r + (.715 - .715 * s) * g + (.072 - .072 * s) * blue,
    (.213 - .213 * s) * r + (.715 + .285 * s) * g + (.072 - .072 * s) * blue,
    (.213 - .213 * s) * r + (.715 - .715 * s) * g + (.072 + .928 * s) * blue]
    .map(v => Math.min(255, Math.max(0, v)) * b).map(v => Math.min(255, v)) as unknown as RGB;
}
export function glassMaterial(samples: RGB[], foreground: RGB, theme: RGB, clarity = 50) {
  const white: RGB = [255, 255, 255], black: RGB = [0, 0, 0];
  const extreme = contrast(foreground, white) >= contrast(foreground, black) ? white : black;
  // Custom midtone text may need the opposite of the current theme. Keep its
  // color intact, changing only the reading material, including the failure path.
  const base = contrast(foreground, theme) >= 5.2 ? theme : extreme;
  const mean = samples.length ? [0, 1, 2].map(i => samples.reduce((n, c) => n + c[i]!, 0) / samples.length) as unknown as RGB : base;
  let tint = mix(base, mean, .06);
  const target = Math.min(4.9, contrast(foreground, extreme) - .03);
  if (contrast(foreground, tint) < target) tint = base;
  if (contrast(foreground, tint) < target) tint = extreme;
  if (!samples.length) return { tint, opacity: 1, blur: 0, target };
  const lights = samples.map(luminance).sort((a, b) => a - b);
  const detail = lights[Math.floor((lights.length - 1) * .95)]! - lights[Math.floor(lights.length * .05)]!;
  const passes = (alpha: number) => samples.every(c => contrast(foreground, mix(c, tint, alpha)) >= target);
  let low = .16, high = 1;
  if (passes(low)) high = low;
  else for (let i = 0; i < 10; i++) { const mid = (low + high) / 2; if (passes(mid)) high = mid; else low = mid; }
  // Small reserve covers thumbnail/interpolation and native blur differences.
  const adaptiveBlur = detail < .015 ? 0 : 8 + Math.min(1, detail * 2) * 16;
  const blur = Math.round(Math.min(32, adaptiveBlur * (100 - Math.max(0, Math.min(100, clarity))) / 50));
  return { tint, opacity: Math.min(1, high + .035), blur, target };
}
