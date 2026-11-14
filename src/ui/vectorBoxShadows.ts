const ns = 'http://www.w3.org/2000/svg';
let nextId = 0;
interface Shadow {
  x: number;
  y: number;
  blur: number;
  spread: number;
  color: string;
  inset: boolean;
}

/** Computed CSS lengths are pixels. Split only top-level commas (colors may
 * contain commas); preserve the browser-resolved color without reinterpreting it. */
export function parseBoxShadows(value: string): Shadow[] | null {
  if (!value || value === 'none') return [];
  const parts: string[] = [];
  let depth = 0,
    start = 0;
  for (let i = 0; i < value.length; i++) {
    if (value[i] === '(') depth++;
    else if (value[i] === ')') depth--;
    else if (value[i] === ',' && depth === 0) {
      parts.push(value.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(value.slice(start));
  const shadows: Shadow[] = [];
  for (const part of parts) {
    const lengths = part.match(/-?(?:\d*\.)?\d+px/g) ?? [];
    if (lengths.length < 2 || lengths.length > 4) return null;
    const [x = 0, y = 0, blur = 0, spread = 0] = lengths.map(Number.parseFloat);
    const color = part
      .replace(/-?(?:\d*\.)?\d+px/g, '')
      .replace(/\binset\b/g, '')
      .trim();
    if (!color || blur < 0) return null;
    shadows.push({ x, y, blur, spread, color, inset: /\binset\b/.test(part) });
  }
  return shadows;
}

function element<K extends keyof SVGElementTagNameMap>(tag: K, attributes: Record<string, string | number>) {
  const node = document.createElementNS(ns, tag);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, String(value));
  return node;
}

/** CSS box shadows use the border-box alpha, independent of its background.
 * Return separate groups so inset shadows stay above the fill and outer shadows
 * below it. The first CSS shadow is nearest the viewer. */
export function createBoxShadows(shadows: Shadow[], width: number, height: number, radius: number) {
  const defs = element('defs', {}),
    outer = element('g', {}),
    inner = element('g', {});
  for (const shadow of [...shadows].reverse()) {
    const id = `vector-shadow-${++nextId}`;
    const pad = Math.abs(shadow.x) + Math.abs(shadow.y) + shadow.blur * 3 + Math.abs(shadow.spread) + 2;
    const filter = element('filter', {
      id,
      filterUnits: 'userSpaceOnUse',
      x: -pad,
      y: -pad,
      width: width + pad * 2,
      height: height + pad * 2,
      'color-interpolation-filters': 'sRGB',
    });
    let input = 'SourceAlpha';
    if (shadow.inset) {
      const invert = element('feComponentTransfer', { in: input, result: 'inverse' });
      invert.append(element('feFuncA', { type: 'table', tableValues: '1 0' }));
      filter.append(invert);
      input = 'inverse';
    }
    if (shadow.spread) {
      filter.append(
        element('feMorphology', {
          in: input,
          operator: shadow.spread > 0 ? 'dilate' : 'erode',
          radius: Math.abs(shadow.spread),
          result: 'spread',
        }),
      );
      input = 'spread';
    }
    filter.append(element('feGaussianBlur', { in: input, stdDeviation: shadow.blur / 2, result: 'blur' }));
    filter.append(element('feOffset', { in: 'blur', dx: shadow.x, dy: shadow.y, result: 'offset' }));
    filter.append(
      element('feComposite', {
        in: 'offset',
        in2: 'SourceAlpha',
        operator: shadow.inset ? 'in' : 'out',
        result: 'mask',
      }),
    );
    filter.append(element('feFlood', { 'flood-color': shadow.color, result: 'color' }));
    filter.append(element('feComposite', { in: 'color', in2: 'mask', operator: 'in' }));
    defs.append(filter);
    const shape = element('rect', { width, height, rx: radius, fill: 'black', filter: `url(#${id})` });
    (shadow.inset ? inner : outer).append(shape);
  }
  return { defs, outer, inner };
}
