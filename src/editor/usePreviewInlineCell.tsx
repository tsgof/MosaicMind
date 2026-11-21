import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import type { WorkspaceStore } from '../state/workspace';
import type { DocumentSession } from './documentSession';
import { holdDocumentEdit } from './pendingDocumentEdits';
import type { BeginPreviewTableCell, TableCellIntent } from './previewTableCellEditing';
import { PreviewInlineTableCell } from './PreviewInlineTableCell';

const pending = '单元格有待应用的修改，请先应用或取消，再保存、切换文档、切换显示方式或关闭窗口。';
type Active = {
  id: number;
  cell: HTMLTableCellElement;
  pane: HTMLElement;
  intent: TableCellIntent;
  value: string;
  session: DocumentSession;
  version: number;
  composing: boolean;
};
export function usePreviewInlineCell(
  store: WorkspaceStore,
  session: DocumentSession | null,
  version: number,
  enabled: boolean,
) {
  const current = useRef<Active | null>(null),
    serial = useRef(0);
  const [edit, setEdit] = useState<Active | null>(null);
  const [error, report] = useState('');
  const set = useCallback((next: Active | null) => {
    current.current = next;
    setEdit(next);
  }, []);
  const begin = useCallback<BeginPreviewTableCell>(
    (cell, load) => {
      const active = current.current;
      if (active && (active.composing || active.value !== active.intent.value)) {
        if (!active.composing) report(pending);
        return;
      }
      const session = store.getState().session,
        pane = cell.closest<HTMLElement>('.markdown-preview-pane');
      if (!session || !pane) return;
      try {
        const intent = load();
        set({
          id: ++serial.current,
          cell,
          pane,
          intent,
          value: intent.value,
          session,
          version: session.localVersion,
          composing: false,
        });
        report('');
      } catch (error) {
        report(error instanceof Error ? error.message : String(error));
      }
    },
    [set, store],
  );
  const active = edit?.session === session ? edit : null;
  const dirty = !!active && (active.value !== active.intent.value || active.composing);
  const stale = !!active && (!enabled || active.version !== version || !active.cell.isConnected);
  useLayoutEffect(() => {
    if (dirty && session) return holdDocumentEdit(session, pending, { mode: true });
  }, [dirty, session]);
  useLayoutEffect(() => {
    if (edit && (edit.session !== session || (!enabled && !dirty))) {
      set(null);
      report('');
    }
  }, [dirty, edit, enabled, session, set]);
  const close = (focus: boolean) => {
    if (!active || current.current?.composing) return;
    set(null);
    report('');
    if (!focus) return;
    const fallback =
      active.cell.closest('.preview-table')?.querySelector<HTMLElement>('.preview-table-edit') ?? active.pane;
    requestAnimationFrame(() => {
      if (store.getState().session !== active.session || current.current) return;
      const target = active.cell.isConnected && active.cell.hasAttribute('tabindex') ? active.cell : fallback;
      if (target.isConnected) target.focus({ preventScroll: true });
    });
  };
  function update(fields: Partial<Pick<Active, 'value' | 'composing'>>) {
    if (current.current) set({ ...current.current, ...fields });
  }
  const overlay = active && (
    <PreviewInlineTableCell
      key={active.id}
      cell={active.cell}
      pane={active.pane}
      inComposition={active.composing}
      value={active.value}
      dirty={dirty}
      stale={stale}
      error={error}
      change={(value) => {
        report('');
        update({ value });
      }}
      composing={(composing) => update({ composing })}
      report={report}
      cancel={close}
      apply={() => {
        const snapshot = current.current;
        if (!snapshot || snapshot.composing) return;
        if (
          store.getState().session !== snapshot.session ||
          snapshot.session.localVersion !== snapshot.version ||
          stale ||
          !snapshot.cell.isConnected
        ) {
          report('正文已经修改，本次暂存未应用。');
          return;
        }
        try {
          snapshot.intent.apply(snapshot.value);
          close(true);
        } catch (error) {
          report(error instanceof Error ? error.message : String(error));
        }
      }}
    />
  );
  return { begin: enabled ? begin : null, overlay, entryError: active ? '' : error };
}
