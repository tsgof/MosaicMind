import { planMarkdownPinyin } from '../../application/markdownPinyin';
import { focusMarkdownInput } from '../markdownInputFocus';
import { sourceOffsetMapper } from '../sourceChanges';
import type { CherryEditorPanelModel } from './CherryEditorPanel';
import { canApplyWritingFormat } from './writingFormats';

export function prepareWritingPinyin(model: CherryEditorPanelModel) {
  const { view, store, canEdit, composing, tablePatch } = model;
  const editor = view.current, session = store.getState().session, content = session?.draft.content;
  const writable = () => editor && view.current === editor && canEdit.current && !composing.current &&
    !editor.state.readOnly && !editor.compositionStarted && !session?.composing && !store.getState().closing &&
    !editor.dom.ownerDocument.querySelector('dialog[open],[role="dialog"][aria-modal="true"]');
  if (!editor || !session || content?.format !== 'markdown' || !writable()) throw new Error('当前不能插入拼音。');
  const selection = editor.state.selection, version = session.localVersion;
  if (!canApplyWritingFormat(editor.state)) throw new Error('请选择普通正文中的一个汉字选区，或放置一个光标。');
  const offset = sourceOffsetMapper(content.source, editor.state.doc);
  const from = offset(selection.main.from), to = offset(selection.main.to), source = content.source;
  return {
    base: source.slice(from, to),
    apply(base: string, reading: string) {
      if (!writable() || store.getState().session !== session || session.localVersion !== version ||
          session.draft.content !== content || !editor.state.selection.eq(selection))
        throw new Error('正文或选区已变化，未插入拼音。请重新打开。');
      const patch = planMarkdownPinyin({ source, from, to, base, reading });
      if (!tablePatch.current?.([patch], { caretFromInsertion: patch.insert.length })) throw new Error('当前编辑器不能修改正文，未插入拼音。');
    },
    focus() { if (writable() && editor.dom.isConnected) focusMarkdownInput(editor); },
  };
}
