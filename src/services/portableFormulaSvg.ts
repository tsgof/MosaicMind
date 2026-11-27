const svgNamespace = 'http://www.w3.org/2000/svg';
const geometry = /^[\d.eE+\-\s]+$/u;
const pathData = /^[MmZzLlHhVvCcSsQqTtAa\d.eE+,\-\s]*$/u;
const transforms = /^(?:(?:matrix|translate|scale|rotate|skew[XY])\([\d.eE+,\-\s]+\)\s*)+$/u;
const color = /^(?:#[a-f\d]{3,8}|[a-z]+|(?:rgba?|hsla?)\([\d.%+\-\s,]+\))$/iu;
const allowedElements = new Set(['g', 'path', 'rect', 'line', 'polygon', 'polyline', 'circle', 'ellipse']);
const measures = new Set(['x', 'y', 'x1', 'y1', 'x2', 'y2', 'rx', 'ry', 'cx', 'cy', 'r', 'width', 'height', 'stroke-width',
  'stroke-opacity', 'fill-opacity', 'opacity', 'stroke-dasharray', 'stroke-dashoffset', 'points']);

function safeAttribute(name: string, value: string): boolean {
  if (name === 'd') return pathData.test(value);
  if (name === 'transform') return transforms.test(value);
  if (name === 'fill' || name === 'stroke') return color.test(value);
  if (name === 'fill-rule') return /^(?:nonzero|evenodd)$/u.test(value);
  if (name === 'stroke-linecap') return /^(?:round|butt|square)$/u.test(value);
  if (name === 'stroke-linejoin') return /^(?:round|miter|bevel)$/u.test(value);
  return measures.has(name) && geometry.test(value);
}

export function portableFormulaSvg(raw: string): string {
  if (raw.length > 2_000_000) throw new Error('Formula SVG exceeds output limit');
  const source = new DOMParser().parseFromString(raw, 'image/svg+xml').documentElement;
  if (source.namespaceURI !== svgNamespace || source.localName !== 'svg') throw new Error('Invalid formula SVG');
  const viewBox = (source.getAttribute('viewBox') ?? '').trim();
  const [x = NaN, y = NaN, width = NaN, height = NaN, ...extra] = viewBox.split(/\s+/u).map(Number);
  if (!geometry.test(viewBox) || extra.length || ![x, y, width, height].every(Number.isFinite) ||
      width <= 0 || height <= 0 || width > 500_000 || height > 500_000) throw new Error('Invalid formula SVG dimensions');
  // MathJax layout uses the actual fallback outlines. Add a small guard around paint/stroke edges.
  const pad = 24;
  const result = document.implementation.createDocument(svgNamespace, 'svg');
  const svg = result.documentElement;
  svg.setAttribute('viewBox', `${x - pad} ${y - pad} ${width + 2 * pad} ${height + 2 * pad}`);
  svg.setAttribute('width', String(Math.ceil((width + 2 * pad) * 0.02)));
  svg.setAttribute('height', String(Math.ceil((height + 2 * pad) * 0.02)));
  svg.setAttribute('color', '#000');
  svg.setAttribute('role', 'img');
  const title = result.createElementNS(svgNamespace, 'title');
  title.textContent = '数学公式';
  svg.append(title);
  if (source.querySelectorAll('*').length > 8_192) throw new Error('Formula SVG exceeds node limit');
  const pending: [Element, Element][] = [[source, svg]];
  let hasInk = false;
  while (pending.length) {
    const [parent, target] = pending.pop()!;
    for (const node of parent.childNodes) {
      if (node.nodeType === 3 && !node.textContent?.trim()) continue;
      if (node.nodeType !== 1) throw new Error('Unexpected formula SVG content');
      const element = node as Element;
      if (element.namespaceURI !== svgNamespace || !allowedElements.has(element.localName) ||
          element.getAttribute('data-mml-node') === 'merror') throw new Error('Unexpected formula SVG element');
      const clean = result.createElementNS(svgNamespace, element.localName);
      for (const { name, value } of element.attributes) {
        if (/^data-(?:c|mml-node)$/u.test(name)) continue;
        if (!safeAttribute(name, value)) throw new Error(`Unexpected formula SVG attribute: ${name}`);
        clean.setAttribute(name, value);
      }
      hasInk ||= element.localName !== 'g';
      target.append(clean);
      pending.push([element, clean]);
    }
  }
  if (!hasInk) throw new Error('No formula paths');
  return new XMLSerializer().serializeToString(svg);
}
