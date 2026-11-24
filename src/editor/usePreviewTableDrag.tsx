import { tableCellPoint } from './previewTableCoordinates';
import { GripHorizontal, GripVertical } from 'lucide-react';
import { useLayoutEffect, useRef, useState, type PointerEvent } from 'react';
import type { ResolveTableActions } from './PreviewTableActions';
import type { TableMoveAction } from './markdownTableMove';

type Point = { x: number; y: number };
type Handle = Point & { kind: TableMoveAction['kind']; from: number; table: HTMLTableElement };
type Drag = {
  handle: Handle; frame: HTMLDivElement; id: number; point: Point;
  snapshot: ReturnType<ResolveTableActions>; listeners: AbortController;
};
const pointOf = (event: PointerEvent): Point => ({ x: event.clientX, y: event.clientY });
const cellAt = (target: Element | null, table: HTMLTableElement) => {
  const cell = target?.closest<HTMLTableCellElement>('th, td');
  return cell?.closest('table') === table ? cell : undefined;
};

export function usePreviewTableDrag(resolve: ResolveTableActions | undefined, offset: number, report: (error: unknown) => void) {
  const drag = useRef<Drag | null>(null);
  const [handle, setHandle] = useState<Handle | null>(null);
  const [drop, setDrop] = useState<{ x: number; y: number; width: number; height: number } | null>(null);
  const release = () => {
    const current = drag.current;
    if (!current) return;
    drag.current = null;
    current.listeners.abort();
    if (current.frame.hasPointerCapture(current.id)) current.frame.releasePointerCapture(current.id);
  };
  useLayoutEffect(() => {
    setHandle(null);
    setDrop(null);
    return release;
  }, [resolve, offset]);
  const clear = () => { setHandle(null); setDrop(null); };
  const cancel = () => { release(); clear(); };
  const targetAt = (current: Drag) => {
    const { point: { x, y }, handle: { table, kind, from }, frame, snapshot } = current;
    if (table.parentElement !== frame || !table.isConnected) return null;
    const cell = cellAt(document.elementFromPoint(x, y), table);
    if (!cell) return null;
    const row = kind === 'move_row', point = tableCellPoint(cell), to = row ? point.row : point.column;
    if ((row ? cell.rowSpan : cell.colSpan) > 1) return null;
    if (to === from || to < (row ? 1 : 0) || to >= (row ? snapshot.rows : snapshot.align.length)) return null;
    const cellRect = cell.getBoundingClientRect(), tableRect = table.getBoundingClientRect(), rect = frame.getBoundingClientRect();
    return { to, line: {
      x: (row ? tableRect.left : to > from ? cellRect.right - 2 : cellRect.left) - rect.left,
      y: (row ? to > from ? cellRect.bottom - 2 : cellRect.top : tableRect.top) - rect.top,
      width: row ? tableRect.width : 2, height: row ? 2 : tableRect.height,
    } };
  };
  const refresh = (current: Drag) => setDrop(targetAt(current)?.line ?? null);
  const start = (event: PointerEvent<HTMLSpanElement>, selected: Handle) => {
    if (!resolve || !event.isPrimary || event.button !== 0 || event.pointerType === 'touch' || drag.current) return;
    event.preventDefault();
    const frame = selected.table.parentElement;
    if (!(frame instanceof HTMLDivElement)) return;
    try {
      report('');
      const snapshot = resolve(offset);
      const row = selected.kind === 'move_row';
      const count = row ? snapshot.rows : snapshot.align.length;
      if (count < (row ? 3 : 2) || selected.from >= count) { clear(); return; }
      frame.setPointerCapture(event.pointerId);
      const listeners = new AbortController();
      const current = { handle: selected, frame, id: event.pointerId, point: pointOf(event), snapshot, listeners };
      drag.current = current;
      setHandle({ ...selected });
      const options = { capture: true, signal: listeners.signal };
      window.addEventListener('scroll', () => refresh(current), options);
      window.addEventListener('blur', cancel, options);
      window.addEventListener('resize', cancel, options);
      window.addEventListener('compositionstart', cancel, options);
      window.addEventListener('pointerout', event => {
        if (event.pointerId === current.id && event.relatedTarget === null) cancel();
      }, options);
      window.addEventListener('keydown', event => {
        if (event.key !== 'Escape' || event.isComposing) return;
        event.preventDefault();
        event.stopPropagation();
        cancel();
      }, options);
    } catch (error) { cancel(); report(error); }
  };
  const move = (event: PointerEvent<HTMLDivElement>) => {
    const current = drag.current;
    if (current) {
      if (event.pointerId === current.id) {
        current.point = pointOf(event);
        const { x, y } = current.point;
        if (x < 0 || y < 0 || x >= window.innerWidth || y >= window.innerHeight || !event.buttons) cancel();
        else refresh(current);
      }
      return;
    }
    if (!resolve || event.pointerType === 'touch' || event.buttons || !(event.target instanceof Element)) { clear(); return; }
    if (event.target.closest('.preview-table-drag-handle')) return;
    const frame = event.currentTarget;
    const table = frame.querySelector<HTMLTableElement>(':scope > table');
    const cell = table && cellAt(event.target, table);
    if (!cell || event.target.closest('a, button, input, select, textarea, [role="button"]')) { clear(); return; }
    const { row, column } = tableCellPoint(cell), rect = frame.getBoundingClientRect();
    const bounds = cell.getBoundingClientRect(), tableRect = table.getBoundingClientRect();
    const viewport = frame.parentElement?.getBoundingClientRect();
    let next: Handle | null = null;
    if (row === 0 && cell.colSpan === 1 && table.rows[0]!.cells.length > 1 && viewport) {
      const left = Math.max(bounds.left, viewport.left), right = Math.min(bounds.right, viewport.right);
      if (right - left >= 20) next = { table, kind: 'move_column', from: column,
        x: (left + right) / 2 - rect.left, y: tableRect.top - rect.top - 10 };
    } else if (row > 0 && cell.rowSpan === 1 && table.rows.length > 2 && viewport && tableRect.left - 20 >= viewport.left - 1) {
      next = { table, kind: 'move_row', from: row,
        x: tableRect.left - rect.left - 10, y: (bounds.top + bounds.bottom) / 2 - rect.top };
    }
    setHandle(previous => previous && next && previous.table === next.table && previous.kind === next.kind &&
      previous.from === next.from && previous.x === next.x && previous.y === next.y ? previous : next);
  };
  const up = (event: PointerEvent<HTMLDivElement>) => {
    const current = drag.current;
    if (!current || event.pointerId !== current.id) return;
    current.point = pointOf(event);
    const target = resolve && targetAt(current);
    cancel();
    if (!target) return;
    try { current.snapshot.apply({ kind: current.handle.kind, from: current.handle.from, to: target.to }); }
    catch (error) { report(error); }
  };
  const onCancel = (event: PointerEvent<HTMLDivElement>) => { if (drag.current?.id === event.pointerId) cancel(); };
  const clearIdle = () => { if (!drag.current) clear(); };
  const isHandle = (target: EventTarget | null) => target instanceof Element && Boolean(target.closest('.preview-table-drag-handle'));
  return {
    move, up, onCancel, clearIdle,
    owns: (event: PointerEvent<HTMLDivElement>) => Boolean(drag.current) || isHandle(event.target),
    overlay: resolve && <>
      {handle && <span aria-hidden="true" className="preview-table-drag-handle" data-axis={handle.kind === 'move_row' ? 'row' : 'column'}
        data-dragging={drag.current !== null} style={{ left: handle.x, top: handle.y }}
        title={handle.kind === 'move_row' ? '拖动数据行；Esc 取消' : '拖动整列；Esc 取消'}
        onPointerDown={event => start(event, handle)}>
        {handle.kind === 'move_row' ? <GripVertical size={14} /> : <GripHorizontal size={14} />}
      </span>}
      {drop && <span aria-hidden="true" className="preview-table-edge-line preview-table-drop-line" style={{ left: drop.x, top: drop.y, width: drop.width, height: drop.height }} />}
    </>,
  };
}
