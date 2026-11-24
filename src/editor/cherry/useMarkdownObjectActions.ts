import { planTapdTableImport } from '../markdownTapdImport';
import { planTableLayout, unavailableTableStructure, type TableLayoutEdit } from '../markdownTableLayoutPlan';
import { useMarkdownMetadataEdit } from './useMarkdownMetadataEdit';
import { planMermaidLayout } from '../../application/markdownMermaidLayout';
import type { ApplyMermaidLayout } from '../mermaidSourceNavigation';
import { planMarkdownCodeLanguage } from '../../application/markdownCodeLanguage';
import { codeBodyInput, planMarkdownCodeBody } from '../../application/markdownCodeBody';
import { redo, undo } from '@codemirror/commands';
import type { ResolveCodeBody } from '../previewCodeBodyEditing';
import type { HostMarkdownPatch } from './cherryAdapter';
import type { SourcePatch } from '../../application/markdownPatch';
import type { ResolveCodeLanguage } from '../PreviewCodeLanguage';
import { useCallback, useRef, useState, type RefObject } from 'react';
import type { EditorView } from '@codemirror/view';
import type { WorkspaceStore } from '../../state/workspace';
import { planMarkdownLink, queryMarkdownLinks } from '../../application/markdownLinkActions';
import { planMarkdownTask } from '../../application/markdownTasks';
import { planMarkdownListText } from '../../application/markdownListText';
import { pendingDocumentEdit } from '../pendingDocumentEdits';
import type { ResolveListText } from '../useListTextEditing';
import type { SetPreviewTask } from '../previewTaskEditing';
import type { DisplayMode } from './markdownDisplayModeOptions';
import type { ResolveVersionedLinkEditor } from '../PreviewObjectActions';
import type { ResolveVersionedImageResize } from '../usePreviewImageWidth';
import { planMarkdownImage, queryMarkdownImages } from '../markdownImages';
import type { ResolveVersionedTableActions } from '../PreviewTableActions';
import { editableTable, planMarkdownTableEdits, planMarkdownTableMove, queryMarkdownTables,
  readNestedTable, readMarkdownTableCellInput, planMarkdownTableCellInput } from '../markdownTables';

function sourceCaret(instance: EditorView, source: string) {
  const position = instance.state.selection.main.head;
  return source.includes('\r\n') ? position + instance.state.doc.lineAt(position).number - 1 : position;
}
export function useMarkdownObjectActions({ store, view, composing, canEdit, mode, patch, report }: {
  store: WorkspaceStore; view: RefObject<EditorView | null>; composing: RefObject<boolean>; canEdit: RefObject<boolean>;
  mode: RefObject<DisplayMode>;
  patch: RefObject<HostMarkdownPatch | null>; report(message: string): void;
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
  const resolveTableActions = useCallback<ResolveVersionedTableActions>((offset, version, sessionId, nested, tapd) => {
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
    const commit = (plan: () => SourcePatch[]) => {
      ensureWritable();
      const active = store.getState().session;
      if (active !== session || active.localVersion !== version || active.draft.content.format !== 'markdown' || active.draft.content.source !== source)
        throw new Error('正文已改变，未修改表格；请重新打开行列操作。');
      const patches = plan();
      if (!patches.length) { report('表格没有改变。'); return; }
      if (!patch.current?.(patches)) throw new Error('当前编辑器暂不可修改，未改变原文。');
      report('表格已更新，可撤销一次还原。');
    };
    if (tapd) {
      const { patches, ...preview } = planTapdTableImport(source, offset);
      return { rows: 0, align: [], apply: unavailableTableStructure, tapd: { ...preview, apply() { commit(() => patches); } } };
    }
    const cell = (row: number, column: number) => {
      const location = { source, tableFrom: offset, row, column, nested: nested ?? false };
      const value = readMarkdownTableCellInput(location);
      return { value, apply(next: string) { if (next !== value) commit(() => planMarkdownTableCellInput(location, next)); } };
    };
    const layout = (action: TableLayoutEdit) => {
      const { patches, ...plan } = planTableLayout(source, offset, action);
      return { ...plan, apply() { commit(() => patches); } };
    };
    if (nested) {
      const table = readNestedTable(source, offset);
      const align = (table.align ?? table.children[0]!.children.map(() => null)).map(value => value ?? 'default' as const);
      return { rows: table.children.length, align, cell, layout,
        apply: unavailableTableStructure };
    }
    const target = queryMarkdownTables(source).find(table => table.from === offset);
    if (!target) throw new Error('无法定位表格，请在更新后的预览中重试。');
    const table = editableTable(target);
    return { rows: table.rows.length, align: table.align, cell, layout,
      apply(action, splitOverlaps) {
        commit(() => action.kind === 'move_row' || action.kind === 'move_column' ? planMarkdownTableMove({ source, tableFrom: offset, action, splitOverlaps: splitOverlaps ?? false }) :
          planMarkdownTableEdits({ source, tableFrom: offset, actions: [action], splitOverlaps: splitOverlaps ?? false }));
      },
    };
  }, [busy, canEdit, mode, patch, report, store, view]);
  const resolveListText = useCallback<ResolveListText>((target, sessionId, version) => {
    const ensureWritable = () => {
      if (objectPanelOpen.current || busy() || !canEdit.current || mode.current !== 'split' || !view.current ||
          view.current.state.readOnly || document.querySelector('dialog[open], [role="dialog"][aria-modal="true"]'))
        throw new Error('只读、非分栏、候选输入或弹窗期间不能修改列表文字。');
    };
    ensureWritable();
    const session = store.getState().session, content = session?.draft.content;
    if (!session || session.sessionId !== sessionId || session.localVersion !== version || content?.format !== 'markdown' ||
        content.source.slice(target.from, target.to) !== target.expected)
      throw new Error('列表预览已过期，请等待更新后重试。');
    const pending = pendingDocumentEdit(session);
    if (pending) throw new Error(pending);
    const { source } = content, revision = session.baseRevision;
    return text => {
      ensureWritable();
      const active = store.getState().session;
      if (active !== session || active.localVersion !== version || active.baseRevision !== revision ||
          active.draft.content.format !== 'markdown' || active.draft.content.source !== source)
        throw new Error('正文或版本已改变，本次暂存未应用。');
      const patches = planMarkdownListText({ source, itemFrom: target.itemFrom, expected: target.expected, text });
      if (patches.length && !patch.current?.(patches)) throw new Error('当前编辑器暂不可修改，未改变原文。');
      if (patches.length) report('列表文字已更新，可撤销一次还原。');
    };
  }, [busy, canEdit, mode, patch, report, store, view]);
  const resolveCodeLanguage = useCallback<ResolveCodeLanguage>((target, sessionId, version) => {
    const snapshot = store.getState().session, content = snapshot?.draft.content;
    const assertWritable = () => {
      if (objectPanelOpen.current || busy() || !canEdit.current || mode.current !== 'split' || !view.current ||
          view.current.state.readOnly || document.querySelector('dialog[open], [role="dialog"][aria-modal="true"]'))
        throw new Error('只读、候选输入或弹窗期间不能修改代码语言。');
      const pending = pendingDocumentEdit(store.getState().session);
      if (pending) throw new Error(pending);
    };
    assertWritable();
    if (!snapshot || snapshot.sessionId !== sessionId || snapshot.localVersion !== version || content?.format !== 'markdown' ||
        content.source.slice(target.from, target.to) !== target.expected)
      throw new Error('代码预览已过期，请等待更新后重试。');
    const { source } = content, revision = snapshot.baseRevision;
    return language => {
      assertWritable();
      const session = store.getState().session;
      if (session !== snapshot || session.localVersion !== version || session.baseRevision !== revision ||
          session.draft.content.format !== 'markdown' || session.draft.content.source !== source)
        throw new Error('正文或版本已改变，未修改代码语言。');
      const edits = planMarkdownCodeLanguage({ source, blockFrom: target.blockFrom, expected: target.expected, language });
      if (!edits.length) return;
      if (!patch.current?.(edits)) throw new Error('编辑器暂不可修改，未改变原文。');
      report('代码语言已更新，可撤销一次还原。');
    };
  }, [busy, canEdit, mode, patch, report, store, view]);
  const resolveCodeBody = useCallback<ResolveCodeBody>((initial, sessionId, initialVersion) => {
    const { session } = store.getState(), instance = view.current;
    const content = session?.draft.content;
    if (!session || session.sessionId !== sessionId || session.localVersion !== initialVersion || content?.format !== 'markdown' ||
      content.source.slice(initial.from, initial.to) !== initial.expected || !instance)
      throw new Error('代码预览已过期，请等待更新后重试。');
    let source = content.source, version = initialVersion, target = initial, applying = false, firstInput = true;
    const current = () => store.getState().session === session && view.current === instance && (applying ||
      session.localVersion === version && session.draft.content.format === 'markdown' && session.draft.content.source === source);
    const assertWritable = () => {
      if (!current()) throw new Error('代码块已改变，未写入。');
      if (objectPanelOpen.current || busy() || !canEdit.current || mode.current !== 'split' || instance.state.readOnly ||
        session.recoveryHold || document.querySelector('dialog[open], [role="dialog"][aria-modal="true"]'))
        throw new Error('只读、候选输入或弹窗期间不能写入代码。');
      const pending = pendingDocumentEdit(session);
      if (pending) throw new Error(pending);
    };
    assertWritable();
    return {
      text: codeBodyInput(target), current,
      input(text) {
        assertWritable();
        const result = planMarkdownCodeBody(target, text, source.length);
        if (!result) return;
        const { patch: change } = result;
        const next = source.slice(0, change.from) + change.insert + source.slice(change.to);
        applying = true;
        try {
          if (!patch.current?.([change], firstInput ? 'typing-start' : 'typing') || session.draft.content.format !== 'markdown' || session.draft.content.source !== next)
            throw new Error('当前编辑器暂不可修改，输入尚未写入。');
          source = next;
          version = session.localVersion;
          target = result.target;
          firstInput = false;
        } finally { applying = false; }
      },
      history(redoing) { assertWritable(); (redoing ? redo : undo)(instance); },
    };
  }, [busy, canEdit, mode, patch, store, view]);
  const setPreviewTask = useCallback<SetPreviewTask>((task, version) => {
    const session = store.getState().session, content = session?.draft.content;
    if (busy() || !canEdit.current || mode.current !== 'split' || view.current?.state.readOnly || document.querySelector('dialog[open], [role="dialog"][aria-modal="true"]')) return;
    if (session?.localVersion !== version || content?.format !== 'markdown') { report('任务预览已过期，请等待更新后重试。'); return; }
    try {
      if (!patch.current?.(planMarkdownTask({ ...task, source: content.source }))) throw new Error('当前编辑器暂不可修改，未改变任务状态。');
      report('');
    } catch (error) { report(error instanceof Error ? error.message : String(error)); }
  }, [busy, canEdit, mode, patch, report, store, view]);
  const applyMermaidLayout = useCallback<ApplyMermaidLayout>((from, layout, sessionId, version) => {
    const { session } = store.getState();
    if (!session || session.sessionId !== sessionId || session.localVersion !== version || session.draft.content.format !== 'markdown')
      throw new Error('图表预览已过期，请等更新后重试。');
    if (busy() || !canEdit.current || mode.current !== 'split' || view.current?.state.readOnly || session.recoveryHold ||
      objectPanelOpen.current || document.querySelector('dialog[open], [role="dialog"][aria-modal="true"]'))
      throw new Error('当前不可修改图表布局。');
    const pending = pendingDocumentEdit(session);
    if (pending) throw new Error(pending);
    const edit = planMermaidLayout(session.draft.content.source, from, layout);
    if (!edit) return;
    if (!patch.current?.([edit])) throw new Error('编辑器暂不可修改，未改变原文。');
    report('图表布局已更新，可一次撤销。');
  }, [busy, canEdit, mode, patch, report, store, view]);
  const resolveMetadataEdit = useMarkdownMetadataEdit({ store, view, busy, canEdit, mode, patch, objectPanelOpen, report });
  return { resolveMetadataEdit, setPreviewTask, applyMermaidLayout, resolveCodeLanguage, resolveCodeBody, resolveListText, resolveTableActions, resolveImageResize, tableOpen, setTableOpen, imageOpen, setImageOpen, openObjectAtCaret, resolveLinkEditor,
    openTable, openImage };
}
