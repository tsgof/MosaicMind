import { TableLayoutOverlap } from '../remapMarkdownTableLayout';
import { findTableLayout } from '../refreshMarkdownTableLayout';
import { VectorField } from '../../ui/VectorField';
import { VectorSelect } from '../../ui/VectorSelect';
import { VectorCopy } from '../../ui/VectorCopy';
import { VectorButton } from '../../ui/VectorButton';
import { useLayoutEffect, useMemo, useRef, useState, type ClipboardEvent } from 'react';
import { useStore } from 'zustand';
import type { WorkspaceStore } from '../../state/workspace';
import type { SourcePatch } from '../../application/markdownPatch';
import {
  changeMarkdownTable,
  editableTable,
  planMarkdownTableEdits,
  queryMarkdownTables,
  type MarkdownTable,
  type TableEdit,
  type TableAction,
} from '../markdownTables';
import './markdownTables.css';
import { pasteMarkdownTableCells } from '../markdownTablePaste';
import { parseMarkdownTableClipboard } from '../parseMarkdownTableClipboard';
import { sortMarkdownTable } from '../markdownTableSort';
import { MarkdownTableSort } from './MarkdownTableSort';
import { MarkdownTableChart } from './MarkdownTableChart';
import { holdDocumentEdit } from '../pendingDocumentEdits';

export function MarkdownTableEditor({
  store,
  disabled,
  preferred,
  initialChart = false,
  writingPrototype = false,
  close,
  applyPatches,
}: {
  store: WorkspaceStore;
  disabled: boolean;
  preferred: number;
  initialChart?: boolean;
  writingPrototype?: boolean;
  close(): void;
  applyPatches(patches: readonly SourcePatch[]): boolean;
}) {
  const capture = () => {
    const session = store.getState().session;
    if (!session || session.draft.content.format !== 'markdown') throw new Error('当前不是 Markdown 文档。');
    const source = session.draft.content.source;
    return { source, sessionId: session.sessionId, version: session.localVersion, tables: queryMarkdownTables(source) };
  };
  const [snapshot, setSnapshot] = useState(capture);
  const first = snapshot.tables.find((table) => preferred >= table.from && preferred <= table.to) ?? snapshot.tables[0];
  const initial = (table: MarkdownTable | undefined) => {
    try {
      return table ? editableTable(table) : null;
    } catch {
      return null;
    }
  };
  const [table, setTable] = useState(() => initial(first));
  const [selected, setSelected] = useState(first?.from ?? -1);
  const [active, setActive] = useState({ row: 0, column: 0 });
  const [actions, setActions] = useState<TableEdit[]>([]);
  const [error, setError] = useState('');
  const [confirmSplit, setConfirmSplit] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  const composing = useRef(false);
  const root = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    root.current?.querySelector<HTMLInputElement>('input,select')?.focus({ preventScroll: true });
  }, []);
  const version = useStore(store, (state) => state.session?.localVersion);
  const stale = version !== snapshot.version || store.getState().session?.sessionId !== snapshot.sessionId;
  const blocked = disabled || stale;
  useLayoutEffect(() => {
    const session = store.getState().session;
    if (actions.length && session?.sessionId === snapshot.sessionId)
      return holdDocumentEdit(session, '表格有待应用修改，请先在可视表格面板应用或放弃，再保存、切换文档或关闭窗口。');
  }, [actions.length, snapshot.sessionId, store]);
  const editCell = (rowIndex: number, column: number, value: string) => {
    if (blocked) return;
    setConfirmSplit(false);
    const last = actions.at(-1);
    if (actions.length >= 512 && !(last?.kind === 'set_cell' && last.row === rowIndex && last.column === column)) {
      setError('本批已达512步，请先应用，再继续编辑。');
      return;
    }
    setTable((current) =>
      current
        ? {
            ...current,
            rows: current.rows.map((row, i) =>
              i === rowIndex ? row.map((cell, j) => (j === column ? value : cell)) : row,
            ),
          }
        : current,
    );
    setActions((previous) => {
      const last = previous.at(-1),
        action: TableAction = { kind: 'set_cell', row: rowIndex, column, value };
      return last?.kind === 'set_cell' && last.row === rowIndex && last.column === column
        ? [...previous.slice(0, -1), action]
        : [...previous, action];
    });
  };
  const update = (action: TableEdit) => {
    if (blocked || composing.current || store.getState().session?.composing || !table) return;
    setConfirmSplit(false);
    if (actions.length >= 512) {
      setError('本批已达512步，请先应用，再继续编辑。');
      return;
    }
    try {
      const sorted = action.kind === 'sort_rows' ? sortMarkdownTable(table, action) : null;
      const order = sorted?.order;
      if (order?.every((index, row) => index === row)) { setError('当前列已是该顺序。'); return; }
      const next = action.kind === 'sort_rows' ? sorted!.table : action.kind === 'paste_cells' ? pasteMarkdownTableCells(table, action) : changeMarkdownTable(table, action);
      if (next === table) { setError('粘贴区域没有变化。'); return; }
      setTable(next);
      setError(action.kind === 'paste_cells' ? `已暂存 ${action.cells.length} 行 × ${action.cells[0]!.length} 列，应用后才写入正文。` : '');
      setConfirmClose(false);
      setActions((previous) => {
        const last = previous.at(-1);
        return last?.kind === 'set_cell' &&
          action.kind === 'set_cell' &&
          last.row === action.row &&
          last.column === action.column
          ? [...previous.slice(0, -1), action]
          : [...previous, action];
      });
      if (next)
        setActive((value) => ({
          row: order ? order.indexOf(value.row) : Math.min(value.row, next.rows.length - 1),
          column: Math.min(value.column, next.align.length - 1),
        }));
    } catch (reason) {
      setError(String(reason instanceof Error ? reason.message : reason));
    }
  };
  const pasteCells = (event: ClipboardEvent<HTMLInputElement>, row: number, column: number) => {
    if (event.defaultPrevented || blocked || composing.current || store.getState().session?.composing || event.clipboardData.files.length) return;
    try {
      const cells = parseMarkdownTableClipboard(event.clipboardData.getData('text/plain'));
      if (!cells) return;
      event.preventDefault();
      update({ kind: 'paste_cells', row, column, cells });
    } catch (reason) {
      event.preventDefault();
      setError(reason instanceof Error ? reason.message : String(reason));
    }
  };
  const refresh = () => {
    if (composing.current || store.getState().session?.composing) return;
    try {
      const next = capture(),
        target = next.tables.find((item) => item.from === selected) ?? next.tables[0];
      setSnapshot(next);
      setSelected(target?.from ?? -1);
      setTable(initial(target));
      setActions([]);
      setError('');
      setConfirmClose(false);
      setActive((value) => ({
        row: Math.min(value.row, Math.max(0, (target?.rows.length ?? 1) - 1)),
        column: Math.min(value.column, Math.max(0, (target?.align.length ?? 1) - 1)),
      }));
    } catch (reason) {
      setError(String(reason instanceof Error ? reason.message : reason));
    }
  };
  const requestClose = () => {
    if (composing.current || store.getState().session?.composing) return;
    if (actions.length) setConfirmClose(true);
    else close();
  };
  const apply = (splitOverlaps = false) => {
    const session = store.getState().session;
    if (blocked || composing.current || session?.composing || !actions.length) return;
    if (
      session?.sessionId !== snapshot.sessionId ||
      session.localVersion !== snapshot.version ||
      session.draft.content.format !== 'markdown' ||
      session.draft.content.source !== snapshot.source
    ) {
      setError('正文已改变，修改保留在面板中；请核对后放弃修改并重新载入。');
      return;
    }
    try {
      const patches = planMarkdownTableEdits({ source: snapshot.source, tableFrom: selected, actions, splitOverlaps });
      if (!patches.length) {
        refresh();
        setError('表格内容没有改变，未写入正文。');
        return;
      }
      if (!applyPatches(patches)) {
        setError('当前不能应用：请结束候选输入、关闭弹窗，并核对文档是否可编辑。修改已保留。');
        return;
      }
      refresh();
      setConfirmSplit(false);
      setError('已应用到正文，可用编辑器撤销一次还原。');
    } catch (reason) {
      setConfirmSplit(reason instanceof TableLayoutOverlap);
      setError(String(reason instanceof Error ? reason.message : reason));
    }
  };
  const mergedGrid = useMemo(() => !!findTableLayout(snapshot.source, selected)?.ranges, [snapshot.source, selected]);
  return (
    <section
      className="markdown-table-editor"
      aria-label="可视表格编辑"
      ref={root}
      onCompositionStart={() => {
        composing.current = true;
      }}
      onCompositionEnd={() => {
        composing.current = false;
      }}
      onMouseDownCapture={(event) => {
        if (composing.current && (event.target as HTMLElement).closest('button,select')) event.preventDefault();
      }}
      onClickCapture={(event) => {
        if (composing.current && (event.target as HTMLElement).closest('button,select')) {
          event.preventDefault();
          event.stopPropagation();
        }
      }}
      onKeyDown={(event) => {
        if (
          event.nativeEvent.isComposing ||
          event.keyCode === 229 ||
          composing.current ||
          store.getState().session?.composing
        )
          return;
        if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
          event.preventDefault();
          apply();
        }
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          requestClose();
        }
      }}
    >
      <div className="table-editor-heading">
        <VectorCopy as="strong">可视表格</VectorCopy>
        <VectorSelect
          aria-label="选择表格"
          value={selected}
          disabled={!!actions.length || stale}
          onChange={(event) => {
            const from = Number(event.target.value),
              target = snapshot.tables.find((item) => item.from === from);
            setSelected(from);
            setTable(initial(target));
            setActive({ row: 0, column: 0 });
            setError('');
          }}
        >
          {snapshot.tables.length ? (
            snapshot.tables.map((item) => (
              <option key={item.from} value={item.from}>
                第 {item.line} 行 ·{' '}
                {item.rows[0]
                  ?.map((value) => value || '空')
                  .join(' / ')
                  .slice(0, 50)}
              </option>
            ))
          ) : (
            <option value={-1}>没有可编辑表格</option>
          )}
        </VectorSelect>
        <VectorCopy as="span">{actions.length ? '待应用修改' : '已与正文同步'}</VectorCopy>
        <VectorButton type="button" onClick={requestClose} aria-label="关闭表格编辑">
          关闭
        </VectorButton>
      </div>
      <VectorCopy as="p" className="table-editor-hint">
        {mergedGrid && '此面板和图表使用完整数据网格，包括合并视图未显示的值。'}
        单元格支持行内 Markdown。Tab 切换单元格；可从当前格粘贴矩形数据；Ctrl+Enter 应用，一次撤销。表头固定；换行请在源码中使用 &lt;br&gt;。
      </VectorCopy>
      {stale && (
        <VectorCopy as="p" role="alert">
          正文已改变，面板修改已保留。请核对后放弃修改并重新载入。
        </VectorCopy>
      )}
      {disabled && (
        <VectorCopy as="p" role="status">
          当前文档只读或处于阅读预览，修改已保留；返回编辑模式后可继续。
        </VectorCopy>
      )}
      {table && (
        <>
          <div className="table-editor-actions" role="group" aria-label="表格结构操作">
            <VectorCopy as="span">
              {active.row === 0 ? '表头' : `第 ${active.row} 行`} · 第 {active.column + 1} 列
            </VectorCopy>
            <VectorButton
              type="button"
              disabled={blocked || active.row === 0}
              onClick={() => update({ kind: 'insert_row', row: active.row })}
            >
              上方插入行
            </VectorButton>
            <VectorButton
              type="button"
              disabled={blocked}
              onClick={() => update({ kind: 'insert_row', row: active.row + 1 })}
            >
              下方插入行
            </VectorButton>
            <VectorButton
              type="button"
              disabled={blocked || active.row === 0}
              onClick={() => update({ kind: 'delete_row', row: active.row })}
            >
              删除行
            </VectorButton>
            <VectorButton
              type="button"
              disabled={blocked}
              onClick={() => update({ kind: 'insert_column', column: active.column })}
            >
              左侧插入列
            </VectorButton>
            <VectorButton
              type="button"
              disabled={blocked}
              onClick={() => update({ kind: 'insert_column', column: active.column + 1 })}
            >
              右侧插入列
            </VectorButton>
            <VectorButton
              type="button"
              disabled={blocked || table.align.length === 1}
              onClick={() => update({ kind: 'delete_column', column: active.column })}
            >
              删除列
            </VectorButton>
            <VectorCopy as="label">
              列对齐
              <VectorSelect
                aria-label="当前列对齐"
                disabled={blocked}
                value={table.align[active.column]}
                onChange={(event) =>
                  update({
                    kind: 'set_alignment',
                    column: active.column,
                    align: event.target.value as MarkdownTable['align'][number],
                  })
                }
              >
                <option value="default">默认</option>
                <option value="left">左对齐</option>
                <option value="center">居中</option>
                <option value="right">右对齐</option>
              </VectorSelect>
            </VectorCopy>
            <VectorButton type="button" disabled={blocked} onClick={() => update({ kind: 'delete_table' })}>
              删除表格
            </VectorButton>
          </div>
          {table.rows.length >= 3 && <MarkdownTableSort column={active.column} disabled={blocked} sort={update} />}
          <div className="table-editor-grid">
            <table aria-label="表格单元格">
              <thead>
                <tr>
                  {table.rows[0]!.map((value, column) => (
                    <th key={column} scope="col">
                      <VectorField
                        aria-label={`表头 第${column + 1}列`}
                        maxLength={8192}
                        value={value}
                        readOnly={blocked}
                        style={{ textAlign: table.align[column] === 'default' ? 'start' : table.align[column] }}
                        onFocus={() => setActive({ row: 0, column })}
                        onChange={(event) => editCell(0, column, event.target.value)}
                        onPaste={(event) => pasteCells(event, 0, column)}
                      />
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {table.rows.slice(1).map((row, index) => (
                  <tr key={index}>
                    {row.map((value, column) => (
                      <td key={column}>
                        <VectorField
                          aria-label={`第${index + 1}行 第${column + 1}列`}
                          maxLength={8192}
                          value={value}
                          readOnly={blocked}
                          style={{ textAlign: table.align[column] === 'default' ? 'start' : table.align[column] }}
                          onFocus={() => setActive({ row: index + 1, column })}
                          onChange={(event) => editCell(index + 1, column, event.target.value)}
                          onPaste={(event) => pasteCells(event, index + 1, column)}
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      {!table && (
        <VectorCopy as="p">
          {actions.at(-1)?.kind === 'delete_table'
            ? '应用后将删除此表格。可放弃修改，或应用后撤销。'
            : '当前表格不在支持范围内，或正文中没有顶层 GFM 表格。可从写作栏的表格插入命令创建，再打开此面板。'}
        </VectorCopy>
      )}
      {table && !actions.length && <MarkdownTableChart key={selected} initiallyOpen={initialChart && selected === preferred} writingPrototype={writingPrototype} store={store} close={requestClose} source={snapshot.source} version={snapshot.version} table={table} disabled={blocked} apply={(patch, replacing) => {
        const session = store.getState().session;
        if (blocked || composing.current || session?.composing || session?.sessionId !== snapshot.sessionId ||
            session.localVersion !== snapshot.version || session.draft.content.format !== 'markdown' ||
            session.draft.content.source !== snapshot.source || !applyPatches([patch])) return false;
        refresh();
        setError(replacing ? '已替换选定图表，可在编辑器中一次撤销。' : '已在表格下方插入图表，可在编辑器中一次撤销。');
        return true;
      }} />}
      <VectorCopy as="div" className="table-editor-footer">
        {confirmSplit && <VectorButton type="button" disabled={blocked || !actions.length} onClick={() => apply(true)}>拆分后继续</VectorButton>}
        <VectorButton type="button" disabled={blocked || !actions.length} onClick={() => apply()}>
          应用到正文
        </VectorButton>
        <VectorButton type="button" onClick={refresh}>
          放弃修改并重新载入
        </VectorButton>
        {error && (
          <VectorCopy as="span" role="status">
            {error}
          </VectorCopy>
        )}
      </VectorCopy>
      {confirmClose && (
        <div className="table-editor-footer" role="alert">
          <VectorCopy as="span">关闭将放弃未应用的表格修改。</VectorCopy>
          <VectorButton type="button" onClick={close}>
            放弃并关闭
          </VectorButton>
          <VectorButton type="button" onClick={() => setConfirmClose(false)}>
            继续编辑
          </VectorButton>
        </div>
      )}
    </section>
  );
}
