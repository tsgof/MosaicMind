import woffPack from '../../vendor/formula-noto-sans-sc/regular.woffpack?url';
import { parse, type Font } from 'opentype.js';
import index from '../../vendor/formula-noto-sans-sc/index.json';
import type { FormulaGlyph, FormulaOutlines } from './renderFormulaVectors';
import { FormulaSvgError } from './formulaSvgClipboard';

const supported = /^(?:\p{Script=Han}|[\u3000-\u303f\uff01-\uff60])$/u;
let loading: Promise<ArrayBuffer> | undefined;
const fonts = new Map<number, Font>();

function loadPack() {
  return loading ??= fetch(woffPack).then(response => {
    if (!response.ok) throw new Error('Cannot load bundled formula font');
    return response.arrayBuffer();
  }).catch(error => { loading = undefined; throw error; });
}

function segmentOf(codePoint: number) {
  let lo = 0, hi = index.ranges.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    const [start = 0, end = 0, segment] = index.ranges[mid]!;
    if (codePoint < start) hi = mid - 1;
    else if (codePoint > end) lo = mid + 1;
    else return segment;
  }
  return undefined;
}

export async function loadFormulaOutlines(text: string): Promise<FormulaOutlines> {
  const data = Array.from(text).some(character => supported.test(character)) ? await loadPack() : undefined;
  const outlines = new Map<string, FormulaGlyph>();
  return (character, variant) => {
    const cached = outlines.get(`${variant}:${character}`);
    if (cached) return cached;
    const codePoint = character.codePointAt(0);
    const segment = supported.test(character) && codePoint !== undefined ? segmentOf(codePoint) : undefined;
    if (data && segment !== undefined && variant === 'normal') {
      let font = fonts.get(segment);
      if (!font) {
        const [offset = 0, count = 0] = index.segments[segment]!;
        font = parse(data.slice(offset, offset + count));
        // Avoid retaining an unbounded number of decoded fonts across documents.
        if (fonts.size >= 12) fonts.delete(fonts.keys().next().value!);
        fonts.set(segment, font);
      }
      const glyphIndex = font.charToGlyphIndex(character);
      if (glyphIndex > 0) {
        const glyph = font.glyphs.get(glyphIndex);
        const outline = glyph.getPath(0, 0, 1000);
        const bounds = outline.getBoundingBox();
        const path = outline.toPathData(1);
        const advance = (glyph.advanceWidth ?? 0) * 1000 / font.unitsPerEm;
        if (path && advance > 0) {
          // Include side bearings where ink protrudes; MathJax uses this width for neighboring nodes.
          const left = Math.max(0, -bounds.x1);
          if (left) {
            for (const command of outline.commands) {
              if ('x' in command) command.x += left;
              if ('x1' in command) command.x1 += left;
              if ('x2' in command) command.x2 += left;
            }
          }
          const result = { path: left ? outline.toPathData(1) : path,
            w: (Math.max(advance, bounds.x2) + left) / 1000, h: Math.max(0, -bounds.y1) / 1000,
            d: Math.max(0, bounds.y2) / 1000 };
          outlines.set(`${variant}:${character}`, result);
          return result;
        }
      }
    }
    const code = codePoint === undefined ? '' : ` U+${codePoint.toString(16).toUpperCase()}`;
    const label = supported.test(character) ? `「${character}」` : '';
    throw new FormulaSvgError(`无法转成便携路径的字符 ${label}${code}${variant === 'normal' ? '' : '（含字形样式）'}`.trim());
  };
}
