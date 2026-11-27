import { useTableMergeSweep } from './useTableMergeSweep';
import type { TapdImportIntent } from './PreviewTapdImport';
import { TableLayoutOverlap } from './remapMarkdownTableLayout';
import { TableMergeConfirmation } from './PreviewTableMerge';
import { selectionRange, tableCellPoint, visibleCellAt, type CellPoint } from './previewTableCoordinates';
import type { TableLayoutEdit, TableLayoutPlan } from './markdownTableLayoutPlan';
import { containsCell } from '../services/markdownTableLayout';
import { PreviewTableCellEditing, type TableCellIntent } from './previewTableCellEditing';
import { pointerCellSelection } from './previewTableCellNavigation';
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
type LayoutIntent = Omit<TableLayoutPlan, 'patches'> & { apply(): void };
type TableSnapshot = { tapd?: TapdImportIntent; rows: number; align: readonly Align[]; apply(action: DirectAction, splitOverlaps?: boolean): void; layout?(action: TableLayoutEdit): LayoutIntent; cell?(row: number, column: number): TableCellIntent };
export type ResolveTableActions = (offset: number, nested?: boolean, tapd?: boolean) => TableSnapshot;
export type ResolveVersionedTableActions = (offset: number, version: number, sessionId: string, nested?: boolean, tapd?: boolean) => TableSnapshot;

const alignments = { default: '默认', left: '左对齐', center: '居中', right: '右对齐' } satisfies Record<Align, string>;
const message = (error: unknown) => error instanceof Error ? error.message : String(error);

export function PreviewTableActions({ offset, onEditTable, resolve, nested, merged, invalidLayout, children }: {
  offset: number; onEditTable: ((offset: number) => void) | undefined;
  resolve: ResolveTableActions | undefined; nested?: boolean; merged?: boolean; invalidLayout?: boolean; children: ReactNode;
}) {
  const id = useId();
  const host = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const table = useRef<HTMLTableElement>(null);
  const rowPicker = useRef<HTMLSelectElement>(null);
  const [snapshot, setSnapshot] = useState<TableSnapshot | null>(null);
  const [cell, setCell] = useState({ row: 0, column: 0 });
  const [anchor, setAnchor] = useState<CellPoint | null>(null);
  const [overlap, setOverlap] = useState<DirectAction | null>(null);
  const [confirm, setConfirm] = useState<LayoutIntent | null>(null);
  const [error, setError] = useState('');
  const open = snapshot !== null;
  const sweep = useTableMergeSweep(open && !confirm && !overlap, (start, end) => { setAnchor(start); setCell(end); });
  const beginCell = useContext(PreviewTableCellEditing);
  usePreviewCellKeyboard(table, !!beginCell && !!resolve, children);
  function editCell(target: HTMLTableCellElement, selection?: ReturnType<typeof pointerCellSelection>) {
    if (!beginCell || !resolve) return;
    edge.clear(); drag.clearIdle();
    beginCell(target, (destination) => {
      const { row, column } = tableCellPoint(destination);
      const intent = resolve(offset, nested).cell?.(row, column);
      if (!intent) throw new Error('此单元格不支持原位编辑，请使用表格面板。');
      return intent;
    }, selection);
  }
  const drag = usePreviewTableDrag(open || nested ? undefined : resolve, offset, reason => setError(message(reason)));
  const edge = usePreviewTableEdge(open || nested ? undefined : resolve, (action, resolveAtPointer) => {
    setError('');
    try { resolveAtPointer(offset).apply(action); }
    catch (reason) { setError(message(reason)); }
  });

  useEffect(() => {
    if (!open) return;
    (invalidLayout ? host.current?.querySelector<HTMLButtonElement>('[data-rebind-layout]') : rowPicker.current)?.focus({ preventScroll: true });
    const dismiss = (event: Event) => {
      if (event.target instanceof Node && !host.current?.contains(event.target)) {
        setSnapshot(null); setConfirm(null); setOverlap(null); setAnchor(null);
      }
    };
    document.addEventListener('pointerdown', dismiss, true);
    return () => document.removeEventListener('pointerdown', dismiss, true);
  }, [open, invalidLayout]);

  useEffect(() => {
    const target = open && table.current ? visibleCellAt(table.current, cell) : null;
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

  useEffect(() => {
    if (!anchor || !table.current) return;
    const range = selectionRange(anchor, cell);
    const cells = Array.from(table.current.rows).flatMap(row => Array.from(row.cells));
    const selected = cells.filter(node => {
      const point = tableCellPoint(node);
      return containsCell(range, point.row, point.column);
    });
    selected.forEach(node => { node.dataset.tableMergeSelection = ''; });
    return () => selected.forEach(node => { delete node.dataset.tableMergeSelection; });
  }, [anchor, cell, children]);
  const close = () => {
    setConfirm(null);
    setOverlap(null);
    setAnchor(null);
    setSnapshot(null);
    trigger.current?.focus({ preventScroll: true });
  };
  const start = () => {
    edge.clear();
    setError('');
    try {
      const next = resolve?.(offset, nested);
      if (next) {
        setCell(previous => ({ row: Math.min(previous.row, next.rows - 1), column: Math.min(previous.column, next.align.length - 1) }));
        setSnapshot(next);
      }
    } catch (reason) { setError(message(reason)); }
  };
  const perform = (action: DirectAction, splitOverlaps = false) => {
    setError('');
    try { snapshot?.apply(action, splitOverlaps); }
    catch (reason) {
      setError(message(reason));
      if (reason instanceof TableLayoutOverlap && !splitOverlaps) setOverlap(action);
      else close();
      return false;
    }
    close();
    return true;
  };
  const { row, column } = cell;
  const range = anchor ? selectionRange(anchor, cell) : undefined;
  const finishLayout = (plan: { apply(): void }) => {
    try { plan.apply(); close(); }
    catch (reason) { setError(message(reason)); setConfirm(null); }
  };
  const layout = (action: TableLayoutEdit) => {
    try {
      setError('');
      const plan = snapshot?.layout?.(action);
      if (!plan) return;
      if (plan.rebind || plan.hidden.length) setConfirm(plan);
      else finishLayout(plan);
    } catch (reason) { setError(message(reason)); }
  };
  const performMove = (action: TableMoveAction) => {
    if (perform(action)) setCell(action.kind === 'move_row' ? { row: action.to, column } : { row, column: action.to });
  };
  return <div ref={host} className="preview-table-controls" onBlur={event => {
    const next = event.relatedTarget;
    // A click on a non-focusable cell can focus the enclosing scroll pane before click.
    if (next instanceof Node && !event.currentTarget.contains(next) && next !== event.currentTarget.closest('.markdown-preview-pane')) {
      setSnapshot(null); setConfirm(null); setOverlap(null); setAnchor(null);
    }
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
      {!invalidLayout && <div>
        <span>点击单元格，或选择行列：</span>
        <label>目标行<select ref={rowPicker} value={row} onChange={event => setCell({ row: Number(event.target.value), column })}>
          {Array.from({ length: snapshot.rows }, (_, index) => <option key={index} value={index}>{index ? `第 ${index} 数据行` : '表头'}</option>)}
        </select></label>
        <label>目标列<select value={column} onChange={event => setCell({ row, column: Number(event.target.value) })}>
          {snapshot.align.map((_, index) => <option key={index} value={index}>第 {index + 1} 列</option>)}
        </select></label>
      </div>}
      {snapshot.layout && !confirm && <div role="group" aria-label="单元格合并操作">
        {!invalidLayout && <>
        <VectorButton type="button" aria-pressed={!!anchor} onClick={() => setAnchor(anchor ? null : cell)}>设为选区起点</VectorButton>
        <VectorButton type="button" disabled={!range || range.top === range.bottom && range.left === range.right || !!confirm}
          onClick={() => range && layout({ kind: 'merge', range })}>合并单元格</VectorButton>
        </>}
        {invalidLayout && <>
          <VectorButton type="button" data-rebind-layout onClick={() => layout({ kind: 'rebind' })}>重新绑定合并布局</VectorButton>
          <VectorButton type="button" onClick={() => layout({ kind: 'discard_invalid' })}>移除失配布局</VectorButton>
        </>}
        {merged && <VectorButton type="button" onClick={() => layout({ kind: 'split', row, column })}>拆分单元格</VectorButton>}
      </div>}
      {confirm && <TableMergeConfirmation {...confirm} confirm={() => finishLayout(confirm)} cancel={() => {
        setConfirm(null);
        requestAnimationFrame(() => (invalidLayout ? host.current?.querySelector<HTMLButtonElement>('[data-rebind-layout]') : rowPicker.current)?.focus({ preventScroll: true }));
      }} />}
      {overlap && <div role="group" aria-label="确认拆分后继续">
        <VectorButton type="button" onClick={() => perform(overlap, true)}>拆分后继续</VectorButton>
        <VectorButton type="button" onClick={() => { setOverlap(null); setError(''); }}>取消行列修改</VectorButton>
      </div>}
      {!nested && !invalidLayout && !confirm && !overlap && <>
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
      </>}
    </div>}
    <div className="preview-table-scroll" onScroll={() => { edge.clear(); drag.clearIdle(); }}>
      <div className="preview-table-edge-frame" data-movable={Boolean(resolve && !nested)} onPointerMove={event => {
        if (drag.owns(event)) edge.clear();
        else edge.move(event);
        drag.move(event);
      }} onPointerUp={drag.up} onLostPointerCapture={drag.onCancel}
        onPointerLeave={() => { edge.clear(); drag.clearIdle(); }} onPointerCancel={event => { edge.clear(); drag.onCancel(event); }}>
      <table ref={table} data-cell-navigation={beginCell && resolve && !nested && !merged && !invalidLayout && !snapshot ? offset : undefined} {...sweep} onClick={event => {
        if (!(event.target instanceof Element) || event.target.closest('a, button, input, select, textarea, [role="button"]') ||
          String(window.getSelection())) return;
        const target = event.target.closest<HTMLTableCellElement>('th, td');
        const targetRow = target?.parentElement;
        if (!(targetRow instanceof HTMLTableRowElement) || !target || target.closest('table') !== event.currentTarget) return;
        if (snapshot) {
          const point = tableCellPoint(target);
          if (point.row >= snapshot.rows || point.column >= snapshot.align.length) return;
          if (event.shiftKey) setAnchor(previous => previous ?? cell);
          setCell(point);
          rowPicker.current?.focus({ preventScroll: true });
        } else if (event.target === target) editCell(target, pointerCellSelection(target, event.clientX, event.clientY));
      }} onKeyDown={event => {
        if (!beginCell || !resolve || !(event.target instanceof HTMLTableCellElement) ||
          event.target.closest('table') !== event.currentTarget || event.nativeEvent.isComposing || event.keyCode === 229 ||
          event.ctrlKey || event.altKey || event.metaKey) return;
        const target = event.target;
        if (!snapshot && !event.shiftKey && (event.key === 'Enter' || event.key === 'F2')) {
          event.preventDefault(); event.stopPropagation(); editCell(target); return;
        }
        const directions = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
        const direction = directions[event.key as keyof typeof directions];
        if (!direction) return;
        const point = tableCellPoint(target);
        const next = { row: point.row + direction[0]! * (direction[0]! > 0 ? target.rowSpan : 1),
          column: point.column + direction[1]! * (direction[1]! > 0 ? target.colSpan : 1) };
        event.preventDefault();
        const destination = visibleCellAt(event.currentTarget, next);
        destination?.focus();
        if (event.shiftKey && destination) { setAnchor(previous => previous ?? point); setCell(next); }
        else if (destination) { setAnchor(null); setCell(next); }
      }}>{children}</table>
      {edge.overlay}
      {drag.overlay}
      </div>
    </div>
  </div>;
}
