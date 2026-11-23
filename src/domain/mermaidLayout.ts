export const mermaidWidths = ['auto', '50%', '75%', '100%'] as const;
export const mermaidAlignments = ['left', 'center', 'right'] as const;
export const mermaidHeightMin = 100, mermaidHeightMax = 800;
export type MermaidLayout = { width: typeof mermaidWidths[number]; align: typeof mermaidAlignments[number]; height?: number };
export const defaultMermaidLayout: MermaidLayout = { width: 'auto', align: 'center' };

export function validMermaidHeight(height: number) {
  return Number.isInteger(height) && height >= mermaidHeightMin && height <= mermaidHeightMax;
}

export function parseMermaidLayout(meta: unknown): MermaidLayout | null {
  if (typeof meta !== 'string') return null;
  const match = /^mm-width=(auto|50%|75%|100%) mm-align=(left|center|right)(?: mm-height=([1-9][0-9]{2})px)?$/u.exec(meta.trim());
  if (!match) return null;
  const height = match[3] ? Number(match[3]) : undefined;
  if (height !== undefined && !validMermaidHeight(height)) return null;
  return { width: match[1] as MermaidLayout['width'], align: match[2] as MermaidLayout['align'], ...(height !== undefined ? { height } : {}) };
}

export function mermaidLayoutMeta(layout: MermaidLayout) {
  if (!mermaidWidths.includes(layout.width) || !mermaidAlignments.includes(layout.align) ||
    layout.height !== undefined && !validMermaidHeight(layout.height)) throw new Error('不支持的图表布局。');
  return `mm-width=${layout.width} mm-align=${layout.align}${layout.height === undefined ? '' : ` mm-height=${layout.height}px`}`;
}

export function mermaidLayoutStyle(layout: MermaidLayout) {
  return { display: 'block', ...(layout.width === 'auto' ? {} : { width: layout.width }), maxWidth: '100%',
    height: layout.height === undefined ? 'auto' : `${layout.height}px`,
    ...(layout.height === undefined ? {} : { objectFit: 'contain' as const, objectPosition: `${layout.align} center` }),
    marginLeft: layout.align === 'left' ? '0' : 'auto', marginRight: layout.align === 'right' ? '0' : 'auto' };
}
