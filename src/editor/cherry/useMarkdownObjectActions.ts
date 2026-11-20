import { useCallback, useRef, useState, type RefObject } from 'react';
import type { EditorView } from '@codemirror/view';
import type { WorkspaceStore } from '../../state/workspace';
import { planMarkdownLink, queryMarkdownLinks } from '../../application/markdownLinkActions';
import { planMarkdownTask } from '../../application/markdownTasks';
import type { SetPreviewTask } from '../previewTaskEditing';
import type { DisplayMode } from './markdownDisplayModeOptions';
import type { SourcePatch } from '../../application/markdownPatch';
import type { ResolveVersionedLinkEditor } from '../PreviewObjectActions';
import type { ResolveVersionedImageResize } from '../usePreviewImageWidth';
import { planMarkdownImage, queryMarkdownImages } from '../markdownImages';
import type { ResolveVersionedTableActions } from '../PreviewTableActions';
import { editableTable, planMarkdownTableEdits, planMarkdownTableMove, queryMarkdownTables } from '../markdownTables';

function sourceCaret(instance: EditorView, source: string) {
  const position = instance.state.selection.main.head;
  return source.includes('\r\n') ? position + instance.state.doc.lineAt(position).number - 1 : position;
}
export function useMarkdownObjectActions({ store, view, composing, canEdit, mode, patch, report }: {
  store: WorkspaceStore; view: RefObject<EditorView | null>; composing: RefObject<boolean>; canEdit: RefObject<boolean>;
  mode: RefObject<DisplayMode>;
  patch: RefObject<((patches: readonly SourcePatch[]) => boolean) | null>; report(message: string): void;
}) {
  const [tableOpen, setTableOpen] = useState<number | null>(null);
  const [imageOpen, setImageOpen] = useState<number | null>(null);
  const busy = useCallback(() => composing.current || !!view.current?.compositionStarted || !!store.getState().session?.composing || store.getState().closing,
    [composing, view, store]);
  const open = useCallback((kind: 'table' | 'image', offset?: number, version?: number) => {
    if (busy() || (kind === 'table' ? tableOpen : imageOpen) !== null) return;
    const session = store.getState().session, instance = view.current;
    if (!session || session.draft.content.format !== 'markdown' || !instance) return;
    if (version !== undefined && (!canEdit.current || session.localVersion !== version)) { report('当前只读或对象预览已过期，请等待预览更新。'); return; }
    try {
      const source = session.draft.content.source;
      const items = kind === 'table' ? queryMarkdownTables(source) : queryMarkdownImages(source);
      if (offset !== undefined && !items.some(item => item.from === offset)) { report('对象已改变，请重新定位。'); return; }
      (kind === 'table' ? setTableOpen : setImageOpen)(offset ?? sourceCaret(instance, source));
    } catch (reason) { report(reason instanceof Error ? reason.message : String(reason)); }
  }, [busy, canEdit, imageOpen, report, store, tableOpen, view]);
  const openTable = useCallback((offset?: number, version?: number) => open('table', offset, version), [open]);
  const openImage = useCallback((offset?: number, version?: number) => open('image', offset, version), [open]);
  const openObjectAtCaret = () => {
    const session = store.getState().session, instance = view.current;
    if (busy() || !canEdit.current || !instance || session?.draft.content.format !== 'markdown') return;
    const source = session.draft.content.source, offset = sourceCaret(instance, source);
    try {
      const image = queryMarkdownImages(source).find(item => offset >= item.from && offset < item.to);
      if (image) { if (imageOpen === null) setImageOpen(image.from); return; }
      const table = queryMarkdownTables(source).find(item => offset >= item.from && offset < item.to);
      if (table) { if (tableOpen === null) setTableOpen(table.from); return; }
      report('将光标放在顶层表格或受管图片内，然后打开对象操作。');
    } catch (reason) { report(reason instanceof Error ? reason.message : String(reason)); }
  };
  const resolveLinkEditor = useCallback<ResolveVersionedLinkEditor>((offset, version) => {
    const session = store.getState().session, content = session?.draft.content;
    if (busy() || !canEdit.current || !session || session.localVersion !== version || content?.format !== 'markdown') return null;
    const { source } = content;
    try { if (!queryMarkdownLinks(source).some(link => link.from === offset)) return null; }
    catch { return null; } // Unsupported object retains the safe open/copy actions.
    return action => {
      if (busy() || !canEdit.current) throw new Error('当前只读、关闭中或正在组合输入，未修改链接。');
      if (store.getState().session !== session || session.localVersion !== version) throw new Error('链接快照已过期，请重新打开链接操作。');
      const patches = planMarkdownLink({ source, linkFrom: offset, action });
      if (!patch.current?.(patches)) throw new Error('当前编辑器暂不可修改，未改变原文。');
      report('');
    };
  }, [busy, canEdit, patch, report, store]);
  const resolveImageResize = useCallback<ResolveVersionedImageResize>((offset, version) => {
    const blocked = () => busy() || !canEdit.current || !view.current || view.current.state.readOnly ||
      !!document.querySelector('dialog[open],[role="dialog"][aria-modal="true"]');
    const session = store.getState().session, content = session?.draft.content;
    if (blocked() || !session || session.localVersion !== version || content?.format !== 'markdown') {
      report('只读、候选输入、弹窗或预览已过期时，不能拖动图片。');
      return null;
    }
    const { source } = content;
    try {
      const image = queryMarkdownImages(source).find(item => item.from === offset);
      if (!image) throw new Error('图片无法定位，请用图片调整面板重新选择。');
      return width => {
        try {
          if (blocked()) throw new Error('当前不能修改图片，已恢复原显示宽度。');
          const active = store.getState().session;
          if (active !== session || active.localVersion !== version || active.draft.content.format !== 'markdown' || active.draft.content.source !== source)
            throw new Error('正文已改变，未应用拖动。请在更新后的预览中重试。');
          const patches = planMarkdownImage({ source, imageFrom: offset, action: { kind: 'set', presentation: { ...image.presentation, width: `${width}px` } } });
          if (!patch.current?.(patches)) throw new Error('当前编辑器暂不可修改，未改变原文。');
          report('图片显示宽度已调整，可撤销一次还原。');
        } catch (error) { report(error instanceof Error ? error.message : String(error)); }
      };
    } catch (error) {
      report(error instanceof Error ? error.message : String(error));
      return null;
    }
  }, [busy, canEdit, patch, report, store, view]);
  const objectPanelOpen = useRef(false);
  objectPanelOpen.current = tableOpen !== null || imageOpen !== null;
  const resolveTableActions = useCallback<ResolveVersionedTableActions>((offset, version, sessionId) => {
    const ensureWritable = () => {
      if (objectPanelOpen.current) throw new Error('请先完成或关闭当前对象面板；未修改正文。');
      if (busy() || !canEdit.current || mode.current !== 'split' || !view.current || view.current.state.readOnly ||
        document.querySelector('dialog[open], [role="dialog"][aria-modal="true"]'))
        throw new Error('只读、非分栏、候选输入或弹窗期间不能就地修改表格。');
    };
    ensureWritable();
    const session = store.getState().session, content = session?.draft.content;
    if (!session || session.sessionId !== sessionId || session.localVersion !== version || content?.format !== 'markdown')
      throw new Error('表格预览已过期，请等待更新后重试。');
    const { source } = content;
    const target = queryMarkdownTables(source).find(table => table.from === offset);
    if (!target) throw new Error('无法定位表格，请在更新后的预览中重试。');
    const table = editableTable(target);
    return { rows: table.rows.length, align: table.align, apply(action) {
      ensureWritable();
      const active = store.getState().session;
      if (active !== session || active.localVersion !== version || active.draft.content.format !== 'markdown' || active.draft.content.source !== source)
        throw new Error('正文已改变，未修改表格；请重新打开行列操作。');
      const patches = action.kind === 'move_row' || action.kind === 'move_column' ? planMarkdownTableMove({ source, tableFrom: offset, action }) :
        planMarkdownTableEdits({ source, tableFrom: offset, actions: [action] });
      if (!patches.length) { report('表格顺序没有改变。'); return; }
      if (!patch.current?.(patches)) throw new Error('当前编辑器暂不可修改，未改变原文。');
      report('表格已更新，可撤销一次还原。');
    } };
  }, [busy, canEdit, mode, patch, report, store, view]);
  const setPreviewTask = useCallback<SetPreviewTask>((task, version) => {
    const session = store.getState().session, content = session?.draft.content;
    if (busy() || !canEdit.current || mode.current !== 'split' || view.current?.state.readOnly || document.querySelector('dialog[open], [role="dialog"][aria-modal="true"]')) return;
    if (session?.localVersion !== version || content?.format !== 'markdown') { report('任务预览已过期，请等待更新后重试。'); return; }
    try {
      if (!patch.current?.(planMarkdownTask({ ...task, source: content.source }))) throw new Error('当前编辑器暂不可修改，未改变任务状态。');
      report('');
    } catch (error) { report(error instanceof Error ? error.message : String(error)); }
  }, [busy, canEdit, mode, patch, report, store, view]);
  return { setPreviewTask, resolveTableActions, resolveImageResize, tableOpen, setTableOpen, imageOpen, setImageOpen, openObjectAtCaret, resolveLinkEditor,
    openTable, openImage };
}
