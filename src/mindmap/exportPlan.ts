import { descendants, topSelection, type MindmapDocument } from './domain';
import { relationVisibility } from './relationships';
import type { Position } from './layout';
export interface ExportOptions {
  scope: 'current' | 'expanded' | 'selection';
  selection: string[];
  folds: Record<string, boolean>;
  paper: 'a4' | 'a3' | 'letter';
  orientation: 'portrait' | 'landscape';
  pdfMode: 'fit' | 'pages';
  margin: number;
}
export const defaultExportOptions = (): ExportOptions => ({
  scope: 'current',
  selection: [],
  folds: {},
  paper: 'a4',
  orientation: 'landscape',
  pdfMode: 'fit',
  margin: 12,
});
export const EXPORT_BUDGET = {
  pages: 64,
  pagePixels: 16_000_000,
  totalPixels: 64_000_000,
  bytes: 64 * 1024 * 1024,
  svgBytes: 16 * 1024 * 1024,
  minPoints: 8,
  overlap: 32,
} as const;
export function exportScope(d: MindmapDocument, options: ExportOptions) {
  const roots = topSelection(
    d,
    options.selection.filter((id) => d.topics.some((t) => t.id === id)),
  );
  if (options.scope === 'selection' && !roots.length) throw Error('请先选择一个或多个分支或自由主题，再重新打开导出。');
  const ids =
    options.scope === 'selection'
      ? descendants(d, roots)
      : options.scope === 'current'
        ? relationVisibility(d, options.folds).visible
        : new Set(d.topics.map((t) => t.id));
  const relationships = d.relationships.filter((r) => ids.has(r.sourceId) && ids.has(r.targetId));
  const crossing = d.relationships.filter((r) => ids.has(r.sourceId) !== ids.has(r.targetId)).length;
  return {
    ids,
    relationships,
    roots,
    omittedTopics: d.topics.length - ids.size,
    omittedRelationships: d.relationships.length - relationships.length,
    crossing,
  };
}
export interface ExportRect {
  x: number;
  y: number;
  width: number;
  height: number;
}
export interface ExportTextBox extends ExportRect {
  id: string;
  fontSize: number;
}
export interface PrintPage {
  rect: ExportRect;
  nodeIds: Set<string>;
  labelIds: Set<string>;
  row: number;
  column: number;
  scale: number;
}
export function paperSize(options: ExportOptions) {
  const sizes = { a4: [210, 297], a3: [297, 420], letter: [215.9, 279.4] } as const;
  const [short, long] = sizes[options.paper];
  if (!Number.isFinite(options.margin) || options.margin < 8 || options.margin > 30)
    throw Error('页边距须为 8–30 mm。');
  return options.orientation === 'landscape' ? { width: long, height: short } : { width: short, height: long };
}
/** Grid coordinates remain stable; every node belongs to one page, and page bounds expand to contain its whole text box. */
export function planPrintPages(
  bounds: ExportRect,
  nodes: Position[],
  fontSizes: ReadonlyMap<string, number>,
  options: ExportOptions,
  labels: ExportTextBox[] = [],
): PrintPage[] {
  const paper = paperSize(options),
    usableWidth = paper.width - 2 * options.margin,
    usableHeight = paper.height - 2 * options.margin - 8;
  if (options.pdfMode === 'fit')
    return [
      {
        rect: bounds,
        nodeIds: new Set(nodes.map((n) => n.id)),
        labelIds: new Set(labels.map((n) => n.id)),
        row: 1,
        column: 1,
        scale: Math.min(usableWidth / bounds.width, usableHeight / bounds.height),
      },
    ];
  const unit = 25.4 / 96,
    w = usableWidth / unit,
    h = usableHeight / unit,
    overlap = EXPORT_BUDGET.overlap;
  const stepX = w - overlap,
    stepY = h - overlap;
  const rows = Math.max(1, Math.ceil((bounds.height - overlap) / stepY)),
    columns = Math.max(1, Math.ceil((bounds.width - overlap) / stepX));
  if (rows * columns > EXPORT_BUDGET.pages)
    throw Error(`分页超过 ${EXPORT_BUDGET.pages} 页预算；请缩小范围、调整布局或使用更大纸张。`);
  const boxes = [
    ...nodes.map((n) => ({ ...n, kind: 'node', fontSize: fontSizes.get(n.id) ?? 16 })),
    ...labels.map((n) => ({ ...n, kind: 'label' })),
  ];
  const assignments = new Map<string, typeof boxes>();
  for (const node of boxes) {
    const c = Math.min(columns - 1, Math.max(0, Math.floor((node.x + node.width / 2 - bounds.x) / stepX))),
      r = Math.min(rows - 1, Math.max(0, Math.floor((node.y + node.height / 2 - bounds.y) / stepY)));
    const key = `${r}:${c}`;
    assignments.set(key, [...(assignments.get(key) ?? []), node]);
  }
  const pages: PrintPage[] = [];
  for (let row = 0; row < rows; row++)
    for (let column = 0; column < columns; column++) {
      const assigned = assignments.get(`${row}:${column}`) ?? [];
      let x = bounds.x + column * stepX,
        y = bounds.y + row * stepY,
        right = x + w,
        bottom = y + h;
      for (const n of assigned) {
        x = Math.min(x, n.x - 8);
        y = Math.min(y, n.y - 8);
        right = Math.max(right, n.x + n.width + 8);
        bottom = Math.max(bottom, n.y + n.height + 8);
      }
      const rect = { x, y, width: right - x, height: bottom - y },
        scale = Math.min(usableWidth / rect.width, usableHeight / rect.height);
      if (assigned.some((n) => (n.fontSize * scale * 72) / 25.4 < EXPORT_BUDGET.minPoints))
        throw Error('节点或关系标签过长或过大，分页后文字低于 8pt；请缩短文字、增加节点宽度或使用更大纸张。');
      pages.push({
        rect,
        nodeIds: new Set(assigned.filter((n) => n.kind === 'node').map((n) => n.id)),
        labelIds: new Set(assigned.filter((n) => n.kind === 'label').map((n) => n.id)),
        row: row + 1,
        column: column + 1,
        scale,
      });
    }
  return pages;
}
