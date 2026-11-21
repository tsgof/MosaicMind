import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createStore } from 'zustand/vanilla';
import type { MarkdownListTextTarget } from '../application/markdownListText';
import type { WorkspaceStore } from '../state/workspace';
import type { DocumentSession } from './documentSession';
import { holdDocumentEdit } from './pendingDocumentEdits';

export type ResolveListText = (
  target: MarkdownListTextTarget,
  sessionId: string,
  version: number,
) => (text: string) => void;

const pending = '列表文字有待应用的修改，请先应用或取消，再保存、切换文档、切换显示方式或关闭窗口。';
const outdated = '正文或编辑状态已改变，暂存未应用。可复制后取消，再重新编辑。';

interface Edit {
  id: number;
  anchor: HTMLElement;
  itemFrom: number;
  original: string;
  value: string;
  caret: number;
  composing: boolean;
  session: DocumentSession;
  version: number;
  revision: number;
  apply: (text: string) => void;
}
interface LocalState {
  edit: Edit | null;
  message: string;
}
const dirty = (edit: Edit) => edit.value !== edit.original || edit.composing;
const current = (edit: Edit, session: DocumentSession | null) =>
  edit.session === session &&
  edit.version === session.localVersion &&
  edit.revision === session.baseRevision &&
  edit.anchor.isConnected;

export function useListTextEditing(
  workspace: WorkspaceStore,
  session: DocumentSession | null,
  version: number,
  revision: number | undefined,
  renderedVersion: number | undefined,
  resolve: ResolveListText | undefined,
) {
  const [store] = useState(() => createStore<LocalState>(() => ({ edit: null, message: '' })));
  const release = useRef<(() => void) | null>(null);
  const serial = useRef(0);
  const clear = useCallback(() => {
    release.current?.();
    release.current = null;
    store.setState({ edit: null, message: '' });
  }, [store]);
  const enabled = !!resolve && !!session && renderedVersion === version;

  useLayoutEffect(() => clear, [clear, session]);
  useLayoutEffect(() => {
    const { edit } = store.getState();
    if (edit && !dirty(edit) && (!enabled || !current(edit, session))) clear();
  }, [clear, enabled, revision, session, store, version]);

  return useMemo(() => {
    const report = (message: string) => store.setState({ message });
    const close = (edit: Edit) => {
      const pane = edit.anchor.closest<HTMLElement>('.markdown-preview-pane');
      clear();
      requestAnimationFrame(() => {
        if (store.getState().edit || workspace.getState().session !== edit.session) return;
        if (edit.anchor.isConnected && edit.anchor.tabIndex === 0) edit.anchor.focus({ preventScroll: true });
        else (pane ?? document.querySelector<HTMLElement>('.markdown-preview-pane'))?.focus({ preventScroll: true });
      });
    };
    return {
      store,
      enabled,
      version,
      revision,
      begin(target: MarkdownListTextTarget, anchor: HTMLElement, caret: number) {
        if (
          !enabled ||
          !resolve ||
          !session ||
          workspace.getState().session !== session ||
          session.localVersion !== renderedVersion
        )
          return;
        const { edit } = store.getState();
        if (edit && dirty(edit)) {
          report(pending);
          return;
        }
        try {
          const apply = resolve(target, session.sessionId, version);
          store.setState({
            edit: {
              id: ++serial.current,
              anchor,
              itemFrom: target.itemFrom,
              original: target.expected,
              value: target.expected,
              caret,
              composing: false,
              session,
              version,
              revision: session.baseRevision,
              apply,
            },
            message: '',
          });
        } catch (error) {
          report(error instanceof Error ? error.message : String(error));
        }
      },
      update(id: number, fields: Partial<Pick<Edit, 'value' | 'composing'>>) {
        const { edit } = store.getState();
        if (edit?.id !== id) return;
        const next = { ...edit, ...fields };
        if (dirty(next)) {
          if (edit.composing !== next.composing) {
            release.current?.();
            release.current = null;
          }
          release.current ??= holdDocumentEdit(edit.session, pending, { mode: true, composing: next.composing });
        } else {
          release.current?.();
          release.current = null;
        }
        store.setState({ edit: next, message: '' });
      },
      report,
      finish(apply: boolean) {
        const { edit } = store.getState();
        if (!edit) return;
        const writable = enabled && current(edit, workspace.getState().session);
        if (edit.composing && (apply || writable)) return;
        if (apply) {
          if (!writable) {
            report(outdated);
            return;
          }
          try {
            edit.apply(edit.value);
          } catch (error) {
            report(error instanceof Error ? error.message : String(error));
            return;
          }
        }
        close(edit);
      },
    };
  }, [clear, enabled, renderedVersion, resolve, revision, session, store, version, workspace]);
}
export type ListTextEditing = ReturnType<typeof useListTextEditing>;
export const listTextOutdated = outdated;
