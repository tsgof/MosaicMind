import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import type { CodeBodyTarget } from '../application/markdownCodeBody';
import type { DocumentSession } from './documentSession';
import { findCodeBodyAnchor, type CodeBodyIntent, type ResolveCodeBody } from './previewCodeBodyEditing';
import { holdDocumentEdit } from './pendingDocumentEdits';
import { PreviewCodeBodyOverlay } from './PreviewCodeBodyOverlay';

const staleMessage = '正文已改变，已停止实时写回；仍可复制下方代码，按 Esc 退出。';
const errorHold = '代码块中有未写入的内容。请修正输入，或按 Esc 放弃未写入的部分。';
type Active = {
  id: number; blockFrom: number; pane: HTMLElement; session: DocumentSession; intent: CodeBodyIntent;
  releaseComposition?: (() => void) | undefined; releaseRejected?: (() => void) | undefined;
};

export function usePreviewCodeBody(session: DocumentSession | null, version: number, renderedVersion: number | undefined,
  resolve: ResolveCodeBody | undefined) {
  const live = useRef<Active>(null), serial = useRef(0);
  const [active, setActive] = useState<Active | null>(null), [error, setError] = useState('');
  const start = useCallback((target: CodeBodyTarget, button: HTMLButtonElement) => {
    if (!resolve || !session || renderedVersion === undefined || live.current) return;
    const pane = button.closest<HTMLElement>('.markdown-preview-pane');
    if (!pane) return;
    try {
      const intent = resolve(target, session.sessionId, renderedVersion);
      const next = { id: ++serial.current, blockFrom: target.blockFrom, pane, intent, session };
      live.current = next;
      setError('');
      setActive(next);
    } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
  }, [resolve, session, renderedVersion]);

  const close = useCallback((focus: boolean, discard = focus) => {
    const edit = live.current;
    if (!edit || edit.releaseComposition || edit.releaseRejected && !discard) return false;
    live.current = null;
    edit.releaseRejected?.();
    setActive(null);
    setError('');
    if (focus) requestAnimationFrame(() => {
      const button = findCodeBodyAnchor(edit.pane, edit.blockFrom)?.querySelector<HTMLElement>('.cherry-edit-code-block');
      (button ?? edit.pane).focus({ preventScroll: true });
    });
    return true;
  }, []);

  useLayoutEffect(() => () => {
    live.current?.releaseComposition?.();
    live.current?.releaseRejected?.();
    live.current = null;
  }, []);
  useLayoutEffect(() => {
    if (active && (!resolve || active.session !== session) && !active.releaseComposition && !active.releaseRejected) close(false);
  }, [active, close, resolve, session, version]);

  const stale = !!active && !active.intent.current();
  const overlay = active && <PreviewCodeBodyOverlay key={active.id} pane={active.pane} blockFrom={active.blockFrom}
    text={active.intent.text} renderedVersion={renderedVersion} stale={stale} error={error || (stale ? staleMessage : '')}
    close={close}
    composition={on => {
      if (live.current !== active) return;
      if (on) active.releaseComposition ??= holdDocumentEdit(active.session, '请完成代码块中的输入法候选。', { mode: true, composing: true });
      else { active.releaseComposition?.(); active.releaseComposition = undefined; }
    }}
    input={text => {
      if (live.current !== active || active.releaseComposition) return;
      active.releaseRejected?.(); active.releaseRejected = undefined;
      try { active.intent.input(text); setError(''); }
      catch (reason) {
        active.releaseRejected = holdDocumentEdit(active.session, errorHold, { mode: true });
        setError(active.intent.current() ? (reason instanceof Error ? reason.message : String(reason)) : staleMessage);
      }
    }}
    history={redo => {
      if (live.current !== active || active.releaseComposition || active.releaseRejected) return;
      try { active.intent.history(redo); close(true); }
      catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
    }}
  />;
  return { start, overlay, entryError: active ? '' : error };
}
