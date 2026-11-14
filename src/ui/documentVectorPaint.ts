import type { DocumentLine } from './documentVectorGeometry';

const namespace = 'http://www.w3.org/2000/svg';
export function createDocumentPaint() {
  const layer = document.createElementNS(namespace, 'svg');
  layer.classList.add('vector-document-paint');
  layer.setAttribute('aria-hidden', 'true'); layer.setAttribute('focusable', 'false');
  return layer;
}

export function paintDocumentLines(layer: SVGSVGElement | SVGGElement, lines: readonly DocumentLine[]) {
  // Keep unchanged glyph runs intact. Replacing the complete layer on every
  // keystroke needlessly reshapes all visible lines and invalidates layout.
  lines.forEach((line, index) => {
    let text = layer.children[index] as SVGTextElement | undefined;
    if (!text) { text = document.createElementNS(namespace, 'text'); layer.append(text); }
    if (text.textContent !== line.text) text.textContent = line.text;
    for (const [name, value] of Object.entries({ x: String(line.x), y: String(line.y), 'dominant-baseline': 'central', fill: line.color, direction: line.direction, 'text-decoration': line.decoration })) {
      if (text.getAttribute(name) !== value) text.setAttribute(name, value);
    }
    if (text.style.font !== line.font) text.style.font = line.font;
    if (text.style.letterSpacing !== line.spacing) text.style.letterSpacing = line.spacing;
  });
  while (layer.children.length > lines.length) layer.lastElementChild!.remove();
}
