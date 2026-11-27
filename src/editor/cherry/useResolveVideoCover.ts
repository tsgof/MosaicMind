import { useCallback, type RefObject } from 'react';
import type { EditorView } from '@codemirror/view';
import { planMarkdownVideoCover, queryMarkdownVideoCovers, verifyMarkdownVideoCover } from '../../application/markdownVideoCover';
import type { WorkspaceStore } from '../../state/workspace';
import { pendingDocumentEdit } from '../pendingDocumentEdits';
import type { ResolveVideoCover } from '../videoCoverEditing';
import type { HostMarkdownPatch } from './cherryAdapter';
import type { DisplayMode } from './markdownDisplayModeOptions';

export function useResolveVideoCover({ store, view, busy, canEdit, mode, objectPanelOpen, patch, report }: {
  store: WorkspaceStore; view: RefObject<EditorView | null>; busy(): boolean; canEdit: RefObject<boolean>;
  mode: RefObject<DisplayMode>; objectPanelOpen: RefObject<boolean>;
  patch: RefObject<HostMarkdownPatch | null>; report(message: string): void;
}) {
  return useCallback<ResolveVideoCover>((videoFrom, sessionId, localVersion) => {
    const ensureWritable = () => {
      const session = store.getState().session;
      if (busy() || !canEdit.current || mode.current !== 'split' || !view.current || view.current.state.readOnly ||
          objectPanelOpen.current || document.querySelector('dialog[open], [role="dialog"][aria-modal="true"]'))
        throw new Error('当前不能修改视频封面。');
      if (!session || session.sessionId !== sessionId || session.localVersion !== localVersion || session.draft.content.format !== 'markdown')
        throw new Error('正文已改变，请等待预览更新后重试。');
      const pending = pendingDocumentEdit(session);
      if (pending) throw new Error(pending);
      return { session, source: session.draft.content.source };
    };
    const { session, source } = ensureWritable();
    const baseRevision = session.baseRevision;
    const { videos, images } = queryMarkdownVideoCovers(source);
    if (!videos.some(video => video.videoFrom === videoFrom)) throw new Error('此视频引用不能设置独立封面。');
    return { images, async apply(posterId, signal) {
      const assertCurrent = () => {
        signal.throwIfAborted();
        const active = ensureWritable();
        if (active.session !== session || active.source !== source || session.baseRevision !== baseRevision)
          throw new Error('视频封面快照已过期。');
      };
      assertCurrent();
      const patches = planMarkdownVideoCover({ source, videoFrom, posterId });
      if (posterId) await verifyMarkdownVideoCover(session.noteId, posterId);
      assertCurrent();
      if (!patch.current?.(patches)) throw new Error('编辑器暂不可修改，未改变原文。');
      report(posterId ? '视频封面已更新，可撤销。' : '视频封面已移除，可撤销。');
    } };
  }, [busy, canEdit, mode, objectPanelOpen, patch, report, store, view]);
}
