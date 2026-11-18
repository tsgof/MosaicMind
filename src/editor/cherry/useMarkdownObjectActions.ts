import { useCallback, useState, type RefObject } from 'react';
import type { EditorView } from '@codemirror/view';
import type { WorkspaceStore } from '../../state/workspace';
import { planMarkdownLink, queryMarkdownLinks } from '../../application/markdownLinkActions';
import type { SourcePatch } from '../../application/markdownPatch';
import type { ResolveVersionedLinkEditor } from '../PreviewObjectActions';
import { queryMarkdownImages } from '../markdownImages';
import { queryMarkdownTables } from '../markdownTables';

function sourceCaret(instance: EditorView, source: string) {
  const position = instance.state.selection.main.head;
  return source.includes('\r\n') ? position + instance.state.doc.lineAt(position).number - 1 : position;
}
export function useMarkdownObjectActions({ store, view, composing, canEdit, patch, report }: {
  store: WorkspaceStore; view: RefObject<EditorView | null>; composing: RefObject<boolean>; canEdit: RefObject<boolean>;
  patch: RefObject<((patches: readonly SourcePatch[]) => boolean) | null>; report(message: string): void;
}) {
  const [tableOpen, setTableOpen] = useState<number | null>(null);
  const [imageOpen, setImageOpen] = useState<number | null>(null);
  const busy = useCallback(() => composing.current || !!view.current?.compositionStarted || !!store.getState().session?.composing || store.getState().closing,
    [composing, view, store]);
  const open = (kind: 'table' | 'image', offset?: number, version?: number) => {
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
  };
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
  return { tableOpen, setTableOpen, imageOpen, setImageOpen, openObjectAtCaret, resolveLinkEditor,
    openTable: (offset?: number, version?: number) => open('table', offset, version),
    openImage: (offset?: number, version?: number) => open('image', offset, version) };
}
