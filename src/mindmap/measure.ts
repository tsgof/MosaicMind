import type { MindmapDocument } from './domain';
import type { LayoutTopic } from './layout';
const cache = new Map<string, { width: number; height: number }>();
let context: CanvasRenderingContext2D | null = null;
export function measureTopics(d: MindmapDocument): LayoutTopic[] {
  context ??= document.createElement('canvas').getContext('2d');
  return d.topics.map((t) => {
    const key = `${t.style.width}:${t.style.fontSize}:${t.style.bold}:${t.text}`;
    let size = cache.get(key);
    if (!size) {
      const width = t.style.width,
        available = width - 32,
        fontSize = t.style.fontSize;
      if (context) context.font = `${t.style.bold ? 600 : 400} ${fontSize}px "Segoe UI", "Microsoft YaHei", sans-serif`;
      let lines = 1,
        used = 0;
      for (const c of t.text) {
        if (c === '\n') {
          lines++;
          used = 0;
          continue;
        }
        const w = context?.measureText(c).width ?? fontSize;
        if (used + w > available) {
          lines++;
          used = 0;
        }
        used += w;
      }
      size = { width, height: Math.max(44, Math.ceil(lines * fontSize * 1.5 + 24)) };
      cache.set(key, size);
      if (cache.size > 6000) cache.delete(cache.keys().next().value!);
    }
    return {
      ...size,
      id: t.id,
      parentId: t.parentId,
      order: t.order,
      side: t.side,
      x: t.x,
      y: t.y,
      locked: t.locked,
      collapsed: t.collapsed,
    };
  });
}
