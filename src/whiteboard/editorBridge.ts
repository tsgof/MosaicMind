import { createRoot } from 'react-dom/client';
import { createElement } from 'react';
import { PlaitBoard, SAVING, Transforms, type PlaitElement, type PlaitPlugin, type PlaitOperation, type PlaitTheme } from '@plait/core';
import type { ImageProps, PlaitImageBoard } from '@plait/common';
import type { WhiteboardWorkspace } from './workspace';
import { validateWhiteboard, type BoardElement, type WhiteboardDocument } from './domain';
import { ManagedBoardImage } from './ManagedBoardImage';
import { withGeometryContrast } from './geometryContrast';

export function whiteboardPlugin(workspace: WhiteboardWorkspace, id: string, error: (message: string) => void): PlaitPlugin {
  return board => {
    withGeometryContrast(board);
    Object.assign(board, { hostManaged: true, hostSelectImage: () => { document.dispatchEvent(new CustomEvent('mosaicmind:whiteboard-pick-image', { detail: { id } })); } });
    const apply = board.apply.bind(board), keyDown = board.keyDown.bind(board), globalKeyDown = board.globalKeyDown.bind(board);
    let internal = false, group = crypto.randomUUID(), disposed = false, composing = false, dragging = false, transactionDepth = 0;
    const cleanups: (() => void)[] = [];
    const snapshot = (): WhiteboardDocument => ({ ...workspace.get(id)!.document, elements: board.children as BoardElement[], viewport: board.viewport as WhiteboardDocument['viewport'], theme: board.theme as WhiteboardDocument['theme'] });
    const content = (op: PlaitOperation) => op.type !== 'set_selection' && op.type !== 'set_viewport';
    const blocked = () => disposed || !workspace.visible || !workspace.canEdit(id) || workspace.store.getState().activeId !== id;
    const applyValidated = (op: PlaitOperation) => {
      if (internal || !content(op)) { apply(op); return; }
      if (blocked()) throw Error('read_only');
        // Plait's immutable transform runs first on a detached structural draft.
        // No live board, history, DOM or host state changes during validation.
        const probe = { children: board.children, viewport: board.viewport, selection: board.selection, theme: board.theme } as PlaitBoard;
        Transforms.transform(probe, op);
        validateWhiteboard({ ...snapshot(), elements: probe.children, theme: probe.theme }, transactionDepth > 0);
        SAVING.set(board, false); apply(op); board.history = { undos: [], redos: [] };
    };
    const render = (document: WhiteboardDocument) => {
      internal = true;
      try {
        SAVING.set(board, false);
        // Replace through real Plait operations so component/render caches and
        // path refs are updated. The host alone owns undo snapshots.
        const ids = new Set(document.elements.map(e => e.id));
        for (let n = board.children.length - 1; n >= 0; n--) if (!ids.has(board.children[n]!.id)) apply({ type: 'remove_node', path: [n], node: board.children[n]! });
        for (const [n, node] of document.elements.entries()) {
          if (board.children[n]?.id === node.id && JSON.stringify(board.children[n]) === JSON.stringify(node)) continue;
          const old = board.children.findIndex(e => e.id === node.id);
          if (old >= 0) apply({ type: 'remove_node', path: [old], node: board.children[old]! });
          apply({ type: 'insert_node', path: [n], node: node as PlaitElement });
        }
        if (JSON.stringify(board.theme) !== JSON.stringify(document.theme)) apply({ type: 'set_theme', properties: board.theme, newProperties: document.theme as PlaitTheme });
        board.history = { undos: [], redos: [] };
      } finally { internal = false; }
    };
    const transaction = (action: () => void) => {
      if (transactionDepth) { action(); return; }
      if (!dragging && !composing) group = crypto.randomUUID();
      const baseline = snapshot(), selection = board.selection;
      transactionDepth++;
      try {
        action();
        const next = validateWhiteboard(snapshot());
        if (contentChanged(baseline, next)) workspace.change(id, next, group, true);
      } catch (e) {
        // Plait schedules its render notification in a microtask. Roll back the
        // complete synchronous command before that render or any host save.
        render(baseline); board.selection = selection; error(String(e));
      } finally { transactionDepth--; }
    };
    const contentChanged = (before: WhiteboardDocument, next: WhiteboardDocument) => before.elements !== next.elements || before.theme !== next.theme;
    board.apply = op => { if (internal || !content(op)) apply(op); else transaction(() => applyValidated(op)); };
    board.undo = () => { workspace.undo(id); }; board.redo = () => { workspace.undo(id, true); };
    const handleKey = (e: KeyboardEvent, next: (e: KeyboardEvent) => void) => {
      if (!workspace.visible || workspace.store.getState().activeId !== id || disposed) return;
      if (composing || e.isComposing || e.keyCode === 229) return;
      const target = e.target instanceof Element ? e.target : null;
      if (target?.closest('dialog,[role="dialog"],input,textarea') && !target.closest('.drawnix')) return;
      const key = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && ['s', 'z', 'y', 'w'].includes(key)) {
        if (e.defaultPrevented) return; e.preventDefault();
        if (key === 's') void workspace.save(id);
        if (key === 'w') void workspace.close(id);
        if (key === 'z' || key === 'y') workspace.undo(id, key === 'y' || e.shiftKey);
        return;
      }
      // Tab retains standard focus traversal; node creation has toolbar and Enter.
      if (e.key === 'Tab') return;
      if (blocked()) return;
      if (!dragging) group = crypto.randomUUID(); transaction(() => next(e));
    };
    board.keyDown = e => handleKey(e, keyDown); board.globalKeyDown = e => handleKey(e, globalKeyDown);
    const down = board.pointerDown.bind(board), up = board.pointerUp.bind(board);
    board.pointerDown = e => { group = crypto.randomUUID(); dragging = true; transaction(() => down(e)); };
    board.pointerUp = e => { try { transaction(() => up(e)); } finally { dragging = false; } };
    for (const key of ['pointerMove', 'globalPointerMove', 'globalPointerUp', 'pointerCancel'] as const) {
      const original = board[key].bind(board);
      board[key] = (event: PointerEvent) => { try { transaction(() => original(event)); } finally { if (key === 'globalPointerUp' || key === 'pointerCancel') dragging = false; } };
    }
    for (const key of ['dblClick', 'mousedown', 'mouseup'] as const) {
      const original = board[key].bind(board); board[key] = event => transaction(() => original(event));
    }
    const deleteFragment = board.deleteFragment.bind(board);
    board.deleteFragment = elements => { group = crypto.randomUUID(); transaction(() => deleteFragment(elements)); };
    const insert = board.insertFragment.bind(board);
    board.insertFragment = (data, point, operation) => {
      if (blocked()) return;
      if (data?.files?.length) { error('请使用“添加图片”，经系统选图和宿主确认后插入。'); return; }
      group = crypto.randomUUID();
      transaction(() => insert(data, point, operation));
    };
    board.drop = () => { error('请使用宿主“添加图片”入口；外部文件不会自动读取。'); return false; };
    const images = board as PlaitBoard & PlaitImageBoard;
    images.renderImage = (container, props) => {
      const root = createRoot(container); const show = (p: ImageProps) => root.render(createElement(ManagedBoardImage, { ...p, documentId: id })); show(props);
      const ref = { destroy: () => root.unmount(), update: (next: Partial<ImageProps>) => { props = { ...props, ...next }; show(props); } };
      return ref;
    };
    bridgeActivators.set(board, () => {
      if (disposed) return;
      const container = PlaitBoard.getBoardContainer(board);
      const start = () => { composing = true; group = crypto.randomUUID(); workspace.update(id, { composing: true }); };
      const end = () => { composing = false; workspace.update(id, { composing: false }); };
      container.addEventListener('compositionstart', start); container.addEventListener('compositionend', end);
      cleanups.push(() => { container.removeEventListener('compositionstart', start); container.removeEventListener('compositionend', end); });
    });
    const unregister = workspace.register(id, { apply: render, busy: () => composing || dragging || PlaitBoard.hasBeenTextEditing(board) });
    bridgeDisposers.set(board, () => { disposed = true; unregister(); cleanups.forEach(f => f()); });
    return board;
  };
}
const bridgeDisposers = new WeakMap<PlaitBoard, () => void>();
const bridgeActivators = new WeakMap<PlaitBoard, () => void>();
export function activateBoardBridge(board: PlaitBoard) { bridgeActivators.get(board)?.(); bridgeActivators.delete(board); }
export function disposeBoardBridge(board: PlaitBoard) { bridgeDisposers.get(board)?.(); bridgeDisposers.delete(board); bridgeActivators.delete(board); }
