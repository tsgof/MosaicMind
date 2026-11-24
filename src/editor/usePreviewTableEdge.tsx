import { tableCellPoint } from './previewTableCoordinates';
import { Plus } from 'lucide-react';
import { useState, type PointerEvent } from 'react';
import { VectorButton } from '../ui/VectorButton';
import type { ResolveTableActions, TableInsert } from './PreviewTableActions';

const hitSlop = 5;
const handleRadius = 9;
const inside = (value: number, start: number, end: number) => Math.max(start + handleRadius, Math.min(value, end - handleRadius));
type Edge = { action: TableInsert; lineX: number; lineY: number; lineLength: number; x: number; y: number; resolve: ResolveTableActions };

export function usePreviewTableEdge(resolve: ResolveTableActions | undefined, insert: (action: TableInsert, resolve: ResolveTableActions) => void) {
  const [edge, setEdge] = useState<Edge | null>(null);
  const clear = () => setEdge(null);
  const move = (event: PointerEvent<HTMLDivElement>) => {
    if (!resolve || event.pointerType === 'touch' || event.buttons || !(event.target instanceof Element)) { clear(); return; }
    if (event.target.closest('.preview-table-edge-insert')) return;
    const cell = event.target.closest<HTMLTableCellElement>('th, td');
    const row = cell?.parentElement;
    const table = row?.closest('table');
    if (!cell || !(row instanceof HTMLTableRowElement) || !table || table.parentElement !== event.currentTarget ||
      event.target.closest('a, button, input, select, textarea, [role="button"]')) { clear(); return; }
    const { row: rowIndex, column } = tableCellPoint(cell);
    const bounds = cell.getBoundingClientRect();
    const rect = table.getBoundingClientRect();
    const frame = event.currentTarget.getBoundingClientRect();
    const { clientX: x, clientY: y } = event;
    const candidates: { action: TableInsert; position: number; distance: number }[] = [
      { action: { kind: 'insert_row', row: rowIndex + cell.rowSpan }, position: bounds.bottom, distance: Math.abs(y - bounds.bottom) },
      { action: { kind: 'insert_column', column }, position: bounds.left, distance: Math.abs(x - bounds.left) },
      { action: { kind: 'insert_column', column: column + cell.colSpan }, position: bounds.right, distance: Math.abs(x - bounds.right) },
    ];
    if (rowIndex > 0) candidates.push({ action: { kind: 'insert_row', row: rowIndex }, position: bounds.top, distance: Math.abs(y - bounds.top) });
    const best = candidates.reduce((a, b) => a.distance <= b.distance ? a : b);
    if (best.distance > hitSlop) { clear(); return; }
    const horizontal = best.action.kind === 'insert_row';
    const viewport = event.currentTarget.parentElement?.getBoundingClientRect() ?? frame;
    const next = {
      action: best.action, resolve,
      lineX: (horizontal ? rect.left : best.position) - frame.left,
      lineY: (horizontal ? best.position : rect.top) - frame.top,
      lineLength: horizontal ? rect.width : rect.height,
      x: inside(horizontal ? x : best.position, Math.max(rect.left, viewport.left), Math.min(rect.right, viewport.right)) - frame.left,
      y: inside(horizontal ? best.position : y, rect.top, rect.bottom) - frame.top,
    };
    setEdge(next);
  };
  const visible = edge && edge.resolve === resolve ? edge : null;
  const horizontal = visible?.action.kind === 'insert_row';
  return {
    move, clear,
    overlay: visible && <>
      <span className="preview-table-edge-line" aria-hidden="true" style={{ left: visible.lineX, top: visible.lineY,
        width: horizontal ? visible.lineLength : 2, height: horizontal ? 2 : visible.lineLength }} />
      <VectorButton type="button" tabIndex={-1} className="preview-table-edge-insert"
        aria-label={horizontal ? '在此交界线插入行' : '在此交界线插入列'}
        style={{ left: visible.x, top: visible.y }}
        onPointerDown={event => event.preventDefault()}
        onClick={() => { clear(); insert(visible.action, visible.resolve); }}><Plus size={12} aria-hidden="true" /></VectorButton>
    </>,
  };
}
