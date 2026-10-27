import { styleResolver } from './styles';
import type { MindmapDocument } from './domain';
import type { LayoutTopic } from './layout';
const cache = new Map<string, { width: number; height: number }>();
let context: CanvasRenderingContext2D | null = null;
export function topicLines(text: string, available: number, measure: (text: string) => number): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split('\n')) {
    let line = '';
    for (const c of paragraph) {
      if (line && measure(line + c) > available) {
        lines.push(line);
        line = '';
      }
      line += c;
    }
    lines.push(line);
  }
  return lines;
}
export function textWidth(width: number, shape: string | undefined) {
  return shape === 'diamond' ? width / 2 - 8 : shape === 'ellipse' || shape === 'pill' ? width * 0.68 - 4 : width - 32;
}
export function measureTopics(d: MindmapDocument): LayoutTopic[] {
  context ??= document.createElement('canvas').getContext('2d');
  const { resolve } = styleResolver(d);
  return d.topics.map((topic) => {
    const t = { ...topic, style: resolve(topic) };
    const key = `${t.style.width}:${t.style.fontSize}:${t.style.bold}:${t.style.shape}:${t.text}`;
    let size = cache.get(key);
    if (!size) {
      const width = t.style.width,
        available = textWidth(width, t.style.shape),
        fontSize = t.style.fontSize;
      if (context) context.font = `${t.style.bold ? 600 : 400} ${fontSize}px "Segoe UI", "Microsoft YaHei", sans-serif`;
      const lines = topicLines(
        t.text || '空主题',
        available,
        (value) => context?.measureText(value).width ?? [...value].length * fontSize,
      ).length;
      const contentHeight = lines * fontSize * 1.5;
      const height =
        t.style.shape === 'diamond'
          ? contentHeight * 2 + 32
          : t.style.shape === 'ellipse' || t.style.shape === 'pill'
            ? contentHeight / 0.6 + 24
            : contentHeight + 24;
      size = { width, height: Math.max(44, Math.ceil(height)) };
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
