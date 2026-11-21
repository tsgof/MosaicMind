import { PreviewTableCellEditing, type TableCellIntent } from './previewTableCellEditing';
import { usePreviewCellKeyboard } from './usePreviewCellKeyboard';
import { useContext, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { VectorButton } from '../ui/VectorButton';
import type { TableMoveAction } from './markdownTableMove';
import type { TableAction } from './markdownTables';
import './previewTableActions.css';
import { usePreviewTableDrag } from './usePreviewTableDrag';
import { usePreviewTableEdge } from './usePreviewTableEdge';

type DirectAction = Extract<TableAction, { kind: 'insert_row' | 'delete_row' | 'insert_column' | 'delete_column' | 'set_alignment' }> | TableMoveAction;
export type TableInsert = Extract<DirectAction, { kind: 'insert_row' | 'insert_column' }>;
type Align = Extract<DirectAction, { kind: 'set_alignment' }>['align'];
type TableSnapshot = { rows: number; align: readonly Align[]; apply(action: DirectAction): void; cell?(row: number, column: number): TableCellIntent };
export type ResolveTableActions = (offset: number) => TableSnapshot;
export type ResolveVersionedTableActions = (offset: number, version: number, sessionId: string) => TableSnapshot;

const alignments = { default: '默认', left: '左对齐', center: '居中', right: '右对齐' } satisfies Record<Align, string>;
const message = (error: unknown) => error instanceof Error ? error.message : String(error);

export function PreviewTableActions({ offset, onEditTable, resolve, children }: {
  offset: number; onEditTable: ((offset: number) => void) | undefined;
  resolve: ResolveTableActions | undefined; children: ReactNode;
}) {
  const id = useId();
  const host = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const table = useRef<HTMLTableElement>(null);
  const rowPicker = useRef<HTMLSelectElement>(null);
  const [snapshot, setSnapshot] = useState<TableSnapshot | null>(null);
  const [cell, setCell] = useState({ row: 0, column: 0 });
  const [error, setError] = useState('');
  const open = snapshot !== null;
  const beginCell = useContext(PreviewTableCellEditing);
  usePreviewCellKeyboard(table, !!beginCell && !!resolve, children);
  function editCell(target: HTMLTableCellElement) {
    if (!beginCell || !resolve) return;
    const row = (target.parentElement as HTMLTableRowElement).rowIndex, column = target.cellIndex;
    edge.clear(); drag.clearIdle();
    beginCell(target, () => {
      const intent = resolve(offset).cell?.(row, column);
      if (!intent) throw new Error('此单元格不支持原位编辑，请使用表格面板。');
      return intent;
    });
  }
  const drag = usePreviewTableDrag(open ? undefined : resolve, offset, reason => setError(message(reason)));
  const edge = usePreviewTableEdge(open ? undefined : resolve, (action, resolveAtPointer) => {
    setError('');
    try { resolveAtPointer(offset).apply(action); }
    catch (reason) { setError(message(reason)); }
  });

  useEffect(() => {
    if (!open) return;
    rowPicker.current?.focus({ preventScroll: true });
    const dismiss = (event: Event) => {
      if (event.target instanceof Node && !host.current?.contains(event.target)) setSnapshot(null);
    };
    document.addEventListener('pointerdown', dismiss, true);
    return () => document.removeEventListener('pointerdown', dismiss, true);
  }, [open]);

  useEffect(() => {
    const target = open ? table.current?.rows[cell.row]?.cells[cell.column] : null;
    if (!target) return;
    target.dataset.tableActionTarget = '';
    const scroller = target.closest('.preview-table-scroll');
    if (scroller) {
      const visible = scroller.getBoundingClientRect(), bounds = target.getBoundingClientRect();
      if (bounds.left < visible.left || bounds.width > visible.width) scroller.scrollLeft += bounds.left - visible.left;
      else if (bounds.right > visible.right) scroller.scrollLeft += bounds.right - visible.right;
    }
    return () => { delete target.dataset.tableActionTarget; };
  }, [cell, children, open]);

  const close = () => {
    setSnapshot(null);
    trigger.current?.focus({ preventScroll: true });
  };
  const start = () => {
    edge.clear();
    setError('');
    try {
      const next = resolve?.(offset);
      if (next) {
        setCell(previous => ({ row: Math.min(previous.row, next.rows - 1), column: Math.min(previous.column, next.align.length - 1) }));
        setSnapshot(next);
      }
    } catch (reason) { setError(message(reason)); }
  };
  const perform = (action: DirectAction) => {
    setError('');
    try { snapshot?.apply(action); }
    catch (reason) { setError(message(reason)); close(); return false; }
    close();
    return true;
  };
  const { row, column } = cell;
  const performMove = (action: TableMoveAction) => {
    if (perform(action)) setCell(action.kind === 'move_row' ? { row: action.to, column } : { row, column: action.to });
  };
  return <div ref={host} className="preview-table-controls" onBlur={event => {
    const next = event.relatedTarget;
    // A click on a non-focusable cell can focus the enclosing scroll pane before click.
    if (next instanceof Node && !event.currentTarget.contains(next) && next !== event.currentTarget.closest('.markdown-preview-pane')) setSnapshot(null);
  }} onKeyDown={event => {
    if (event.key === 'Escape' && open && !event.nativeEvent.isComposing) { event.stopPropagation(); close(); }
  }}>
    <div className="preview-table-tools">
      {resolve && <VectorButton ref={trigger} type="button" className="preview-table-edit" aria-expanded={open}
        aria-controls={open ? id : undefined} onClick={open ? close : start}>行列操作</VectorButton>}
      {onEditTable && <VectorButton type="button" className="preview-table-edit" onClick={() => onEditTable(offset)}>编辑表格</VectorButton>}
    </div>
    {error && <p role="alert" className="preview-table-error">{error}</p>}
    {snapshot && <div id={id} role="group" aria-label="表格行列操作" className="preview-table-actions">
      <div>
        <span>点击单元格，或选择行列：</span>
        <label>目标行<select ref={rowPicker} value={row} onChange={event => setCell({ row: Number(event.target.value), column })}>
          {Array.from({ length: snapshot.rows }, (_, index) => <option key={index} value={index}>{index ? `第 ${index} 数据行` : '表头'}</option>)}
        </select></label>
        <label>目标列<select value={column} onChange={event => setCell({ row, column: Number(event.target.value) })}>
          {snapshot.align.map((_, index) => <option key={index} value={index}>第 {index + 1} 列</option>)}
        </select></label>
      </div>
      <div role="group" aria-label="行操作">
        <VectorButton type="button" disabled={row === 0} onClick={() => perform({ kind: 'insert_row', row })}>上方插入行</VectorButton>
        <VectorButton type="button" onClick={() => perform({ kind: 'insert_row', row: row + 1 })}>下方插入行</VectorButton>
        <VectorButton type="button" disabled={row === 0} onClick={() => perform({ kind: 'delete_row', row })}>删除行</VectorButton>
        <VectorButton type="button" disabled={row <= 1} onClick={() => performMove({ kind: 'move_row', from: row, to: row - 1 })}>上移行</VectorButton>
        <VectorButton type="button" disabled={row === 0 || row >= snapshot.rows - 1} onClick={() => performMove({ kind: 'move_row', from: row, to: row + 1 })}>下移行</VectorButton>
      </div>
      <div role="group" aria-label="列操作">
        <VectorButton type="button" onClick={() => perform({ kind: 'insert_column', column })}>左侧插入列</VectorButton>
        <VectorButton type="button" onClick={() => perform({ kind: 'insert_column', column: column + 1 })}>右侧插入列</VectorButton>
        <VectorButton type="button" disabled={snapshot.align.length === 1} onClick={() => perform({ kind: 'delete_column', column })}>删除列</VectorButton>
        <VectorButton type="button" disabled={column === 0} onClick={() => performMove({ kind: 'move_column', from: column, to: column - 1 })}>左移列</VectorButton>
        <VectorButton type="button" disabled={column >= snapshot.align.length - 1} onClick={() => performMove({ kind: 'move_column', from: column, to: column + 1 })}>右移列</VectorButton>
      </div>
      <div role="group" aria-label="目标列对齐">
        {Object.entries(alignments).map(([value, label]) => <VectorButton key={value} type="button"
          aria-pressed={snapshot.align[column] === value} disabled={snapshot.align[column] === value}
          onClick={() => perform({ kind: 'set_alignment', column, align: value as Align })}>{label}</VectorButton>)}
      </div>
    </div>}
    <div className="preview-table-scroll" onScroll={() => { edge.clear(); drag.clearIdle(); }}>
      <div className="preview-table-edge-frame" data-movable={Boolean(resolve)} onPointerMove={event => {
        if (drag.owns(event)) edge.clear();
        else edge.move(event);
        drag.move(event);
      }} onPointerUp={drag.up} onLostPointerCapture={drag.onCancel}
        onPointerLeave={() => { edge.clear(); drag.clearIdle(); }} onPointerCancel={event => { edge.clear(); drag.onCancel(event); }}>
      <table ref={table} onClick={event => {
        if (!(event.target instanceof Element) || event.target.closest('a, button, input, select, textarea, [role="button"]') ||
          String(window.getSelection())) return;
        const target = event.target.closest<HTMLTableCellElement>('th, td');
        const targetRow = target?.parentElement;
        if (!(targetRow instanceof HTMLTableRowElement) || !target || target.closest('table') !== event.currentTarget) return;
        if (snapshot) {
          if (targetRow.rowIndex >= snapshot.rows || target.cellIndex >= snapshot.align.length) return;
          setCell({ row: targetRow.rowIndex, column: target.cellIndex });
          rowPicker.current?.focus({ preventScroll: true });
        } else if (event.target === target) editCell(target);
      }} onKeyDown={event => {
        if (snapshot || !beginCell || !resolve || !(event.target instanceof HTMLTableCellElement) ||
          event.target.closest('table') !== event.currentTarget || event.nativeEvent.isComposing || event.keyCode === 229 ||
          event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
        const target = event.target;
        if (event.key === 'Enter' || event.key === 'F2') {
          event.preventDefault(); event.stopPropagation(); editCell(target); return;
        }
        const directions = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
        const direction = directions[event.key as keyof typeof directions];
        if (!direction) return;
        const row = (target.parentElement as HTMLTableRowElement).rowIndex;
        event.preventDefault();
        event.currentTarget.rows[row + direction[0]!]?.cells[target.cellIndex + direction[1]!]?.focus();
      }}>{children}</table>
      {edge.overlay}
      {drag.overlay}
      </div>
    </div>
  </div>;
}
