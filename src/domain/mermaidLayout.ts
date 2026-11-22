export const mermaidWidths = ['auto', '50%', '75%', '100%'] as const;
export const mermaidAlignments = ['left', 'center', 'right'] as const;
export type MermaidLayout = { width: typeof mermaidWidths[number]; align: typeof mermaidAlignments[number] };
export const defaultMermaidLayout: MermaidLayout = { width: 'auto', align: 'center' };

export function parseMermaidLayout(meta: unknown): MermaidLayout | null {
  if (typeof meta !== 'string') return null;
  const match = /^mm-width=(auto|50%|75%|100%) mm-align=(left|center|right)$/u.exec(meta.trim());
  return match ? { width: match[1] as MermaidLayout['width'], align: match[2] as MermaidLayout['align'] } : null;
}

export function mermaidLayoutMeta(layout: MermaidLayout) {
  if (!mermaidWidths.includes(layout.width) || !mermaidAlignments.includes(layout.align)) throw new Error('不支持的图表布局。');
  return `mm-width=${layout.width} mm-align=${layout.align}`;
}

export function mermaidLayoutStyle(layout: MermaidLayout) {
  return { display: 'block', ...(layout.width === 'auto' ? {} : { width: layout.width }), maxWidth: '100%', height: 'auto',
    marginLeft: layout.align === 'left' ? '0' : 'auto', marginRight: layout.align === 'right' ? '0' : 'auto' };
}
