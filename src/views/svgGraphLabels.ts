interface Box { x: number; y: number; width: number; height: number }
export interface GraphLabel {
  text: SVGTextElement;
  x: number;
  y: number;
  priority: number;
  active: boolean;
}

/** SVG has native glyph bounds; Sigma's canvas label grid is not a public SVG
 * backend. This small scene adapter uses those bounds and a spatial grid to
 * avoid overlapping labels, without changing graph or camera coordinates. */
export class SvgGraphLabels {
  private metrics = new WeakMap<SVGTextElement, { value: string; box: Box }>();
  clear() { this.metrics = new WeakMap(); }

  place(labels: GraphLabel[], nodes: Box[], width: number, height: number) {
    const grid = new Map<string, Box[]>();
    const cells = (box: Box) => {
      const keys: string[] = [];
      for (let x = Math.floor(box.x / 64); x <= Math.floor((box.x + box.width) / 64); x++)
        for (let y = Math.floor(box.y / 32); y <= Math.floor((box.y + box.height) / 32); y++) keys.push(`${x}:${y}`);
      return keys;
    };
    const occupy = (box: Box) => { for (const key of cells(box)) { const list = grid.get(key) ?? []; list.push(box); grid.set(key, list); } };
    nodes.forEach(occupy);
    for (const label of labels.sort((a,b) => b.priority - a.priority)) {
      const text = label.text;
      let visible = label.active;
      if (visible) {
        const x = Number(text.getAttribute('x') ?? 0), y = Number(text.getAttribute('y') ?? 0);
        let metric = this.metrics.get(text);
        if (!metric || metric.value !== text.textContent) {
          text.style.display = '';
          const glyph = text.getBBox();
          metric = { value: text.textContent ?? '', box: { x: glyph.x - x, y: glyph.y - y, width: glyph.width, height: glyph.height } };
          this.metrics.set(text, metric);
        }
        const box = { ...metric.box, x: label.x + x + metric.box.x - 2, y: label.y + y + metric.box.y - 2, width: metric.box.width + 4, height: metric.box.height + 4 };
        visible = box.x >= 0 && box.y >= 0 && box.x + box.width <= width && box.y + box.height <= height;
        if (visible) for (const key of cells(box)) {
          if ((grid.get(key) ?? []).some(other => box.x < other.x + other.width && box.x + box.width > other.x && box.y < other.y + other.height && box.y + box.height > other.y)) { visible = false; break; }
        }
        if (visible) occupy(box);
      }
      const value = visible ? 'visible' : 'hidden';
      if (text.getAttribute('visibility') !== value) text.setAttribute('visibility', value);
      const display = visible ? '' : 'none';
      if (text.style.display !== display) text.style.display = display;
    }
  }
}
