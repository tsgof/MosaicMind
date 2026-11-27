import { useCallback, useLayoutEffect, useRef } from 'react';
import type { WorkspaceStore } from '../state/workspace';
import type { DocumentSession } from './documentSession';
import type { ResolveTableActions } from './PreviewTableActions';
import type { BeginPreviewTableCell } from './previewTableCellEditing';
import { tableCellPoint } from './previewTableCoordinates';

type Destination = {
  session: DocumentSession;
  revision: number;
  version: number;
  source: string;
  pane: HTMLElement;
  offset: string;
  row: number;
  column: number;
};
export type CellPreviewState = {
  enabled: boolean;
  tabMovesFocus: boolean;
  renderedVersion: number | undefined;
  previewFailed: boolean;
  tableActions: ResolveTableActions | undefined;
};

export function usePreviewCellContinuation(
  store: WorkspaceStore, state: CellPreviewState, begin: BeginPreviewTableCell, report: (error: string) => void,
) {
  const pending = useRef<{ target: Destination; events: AbortController; timer: ReturnType<typeof setTimeout> } | null>(null);
  const cancel = useCallback(() => {
    const request = pending.current;
    pending.current = null;
    if (!request) return;
    clearTimeout(request.timer);
    request.events.abort();
  }, []);
  const unavailable = () => report('单元格已应用，但无法定位下一格。');
  useLayoutEffect(() => cancel, [cancel]);
  useLayoutEffect(() => {
    const request = pending.current;
    if (!request) return;
    const { target } = request;
    const { session, closing } = store.getState();
    if (!state.enabled || closing || session !== target.session || !target.pane.isConnected ||
        target.pane.ownerDocument.activeElement !== target.pane) { cancel(); return; }
    const content = session.draft.content;
    if (session.localVersion !== target.version || session.baseRevision !== target.revision ||
        content.format !== 'markdown' || content.source !== target.source || state.previewFailed) {
      cancel(); unavailable(); return;
    }
    const resolve = state.tableActions;
    if (state.renderedVersion !== target.version || !resolve) return;
    cancel();
    // The source and rendering version are pinned. Never fall forward to another duplicate table.
    const tables = target.pane.querySelectorAll<HTMLTableElement>(`table[data-cell-navigation="${target.offset}"]`);
    const cell = tables.length === 1 ? tables[0]?.rows[target.row]?.cells[target.column] : undefined;
    if (!cell || cell.rowSpan !== 1 || cell.colSpan !== 1 || tableCellPoint(cell).column !== target.column) {
      unavailable(); return;
    }
    begin(cell, (destination) => {
      const { row, column } = tableCellPoint(destination);
      const intent = resolve(Number(target.offset)).cell?.(row, column);
      if (!intent) throw new Error('单元格已应用，但无法编辑下一格。');
      return intent;
    }, 'all');
  });
  return (target: Destination) => {
    cancel();
    target.pane.focus({ preventScroll: true });
    if (target.pane.ownerDocument.activeElement !== target.pane) { unavailable(); return; }
    const events = new AbortController();
    const options = { capture: true, signal: events.signal };
    const doc = target.pane.ownerDocument;
    for (const event of ['pointerdown', 'keydown', 'focusin']) doc.addEventListener(event, cancel, options);
    doc.defaultView?.addEventListener('blur', cancel, options);
    pending.current = { target, events, timer: setTimeout(() => { cancel(); unavailable(); }, 4000) };
  };
}
