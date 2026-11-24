import { useCallback, type RefObject } from 'react';
import type { EditorView } from '@codemirror/view';
import type { WorkspaceStore } from '../../state/workspace';
import { findMarkdownFrontMatter } from '../../domain/markdownFrontMatter';
import { planMarkdownMetadataEdit, queryMarkdownMetadata } from '../../application/markdownMetadataEdit';
import type { ResolveMetadataEdit } from '../markdownMetadataScope';
import { pendingDocumentEdit } from '../pendingDocumentEdits';
import type { HostMarkdownPatch } from './cherryAdapter';
import type { DisplayMode } from './markdownDisplayModeOptions';

export function useMarkdownMetadataEdit({ store, view, busy, canEdit, mode, patch, objectPanelOpen, report }: {
  store: WorkspaceStore; view: RefObject<EditorView | null>; busy(): boolean; canEdit: RefObject<boolean>;
  mode: RefObject<DisplayMode>; patch: RefObject<HostMarkdownPatch | null>; objectPanelOpen: RefObject<boolean>; report(message: string): void;
}) {
  return useCallback<ResolveMetadataEdit>((raw, sessionId, version) => {
    const verify = () => {
      const { session } = store.getState();
      if (!session || session.sessionId !== sessionId || session.localVersion !== version || session.draft.content.format !== 'markdown')
        throw new Error('元数据快照已过期。原文未修改，请重新读取。');
      if (busy() || !canEdit.current || mode.current !== 'split' || !view.current || view.current.state.readOnly || session.recoveryHold ||
        objectPanelOpen.current || document.querySelector('dialog[open], [role="dialog"][aria-modal="true"]'))
        throw new Error('当前不可编辑元数据。请结束其他编辑或组合输入后重试。');
      const pending = pendingDocumentEdit(session);
      if (pending) throw new Error(pending);
      const { source } = session.draft.content;
      const range = findMarkdownFrontMatter(source);
      if (!range || source.slice(range.from, range.to) !== raw) throw new Error('元数据已改变，请重新读取。');
      return source;
    };
    const snapshot = verify();
    return { fields: queryMarkdownMetadata(snapshot), apply(key, value) {
      if (verify() !== snapshot) throw new Error('正文已改变，未写入字段。');
      const edit = planMarkdownMetadataEdit(snapshot, key, value);
      if (!edit) return;
      if (!patch.current?.([edit])) throw new Error('编辑器暂不可修改，未改变原文。');
      report('YAML 字段已更新，可一次撤销。');
    } };
  }, [busy, canEdit, mode, objectPanelOpen, patch, report, store, view]);
}
