import { queryMarkdownLinks, planMarkdownLinkInsertion } from '../../application/markdownLinkActions';
import { focusMarkdownInput } from '../nativeMarkdownInput';
import { canApplyWritingFormat } from './writingFormats';
import type { CherryEditorPanelModel } from './CherryEditorPanel';

export function prepareWritingLink(model: CherryEditorPanelModel) {
  const { store, view, composing, canEdit, tablePatch, resolveLinkEditor } = model;
  const instance = view.current, session = store.getState().session, content = session?.draft.content;
  const blocked = () => !canEdit.current || composing.current || instance?.compositionStarted || instance?.state.readOnly ||
    store.getState().closing || !!store.getState().session?.composing;
  if (!instance || !session || content?.format !== 'markdown' || blocked()) throw new Error('当前不能编辑链接。');
  const selection = instance.state.selection;
  const { from, to } = selection.main;
  const version = session.localVersion, source = content.source;
  if (!canApplyWritingFormat(instance.state) || instance.state.doc.lineAt(from).number !== instance.state.doc.lineAt(to).number)
    throw new Error('请使用单一的行内选区。');
  // CodeMirror normalizes physical EOL; the patch planner uses original UTF-16 offsets.
  const line = instance.state.doc.lineAt(from).number;
  const delta = line === 1 ? 0 : (source.match(/\r\n|\n|\r/gu)?.slice(0, line - 1).join('').length ?? 0) - (line - 1);
  const start = from + delta, end = to + delta;
  const existing = queryMarkdownLinks(source).find(link => start >= link.from && end <= link.to && start < link.to);
  const edit = existing && resolveLinkEditor(existing.from, version);
  return {
    address: existing?.url ?? '', label: existing ? '修改此链接' : '插入链接',
    apply(address: string) {
      if (blocked() || view.current !== instance || store.getState().session !== session || session.localVersion !== version ||
          session.draft.content.format !== 'markdown' || session.draft.content.source !== source || !instance.state.selection.eq(selection))
        throw new Error('正文或选区已改变，未修改链接。请重新打开。');
      if (existing) {
        if (!edit) throw new Error('此链接不能可视修改，请编辑源码。');
        edit({ kind: 'set', url: address.trim() });
      } else if (!tablePatch.current?.(planMarkdownLinkInsertion(source, start, end, address))) throw new Error('未插入链接，请重新打开。');
    },
    focus() { if (!blocked() && view.current === instance) focusMarkdownInput(instance); },
  };
}
