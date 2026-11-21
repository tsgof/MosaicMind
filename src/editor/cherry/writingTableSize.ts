import { planMarkdownTableSize } from '../markdownTableSize';
import { sourceOffsetMapper } from '../sourceChanges';
import { focusMarkdownInput } from '../markdownInputFocus';
import type { CherryEditorPanelModel } from './CherryEditorPanel';

export function prepareTableSize(model: CherryEditorPanelModel) {
  const { store, view, composing, canEdit, tablePatch } = model;
  const editor = view.current,
    session = store.getState().session,
    content = session?.draft.content;
  const canWrite = () =>
    editor &&
    canEdit.current &&
    !composing.current &&
    !editor.state.readOnly &&
    model.tableOpen === null &&
    model.imageOpen === null &&
    !editor.compositionStarted &&
    !store.getState().closing &&
    !session?.composing &&
    !editor.dom.ownerDocument.querySelector('dialog[open],[role="dialog"][aria-modal="true"]');
  if (!editor || !session || content?.format !== 'markdown' || !canWrite()) throw new Error('当前不能创建表格。');
  const selection = editor.state.selection,
    version = session.localVersion;
  if (selection.ranges.length !== 1) throw new Error('请选择一个光标或选区，再创建表格。');
  const {
    source,
    textFormat: { eol },
  } = content;
  const offset = sourceOffsetMapper(source, editor.state.doc);
  const { anchor, head } = selection.main;
  const fixed = { source, anchor: offset(anchor), head: offset(head), eol };
  const current = () =>
    view.current === editor &&
    store.getState().session === session &&
    session.localVersion === version &&
    session.draft.content === content &&
    editor.state.selection.eq(selection);
  return {
    current,
    apply(dataRows: number, columns: number) {
      if (!current() || !canWrite()) throw new Error('正文或选区已变化，未创建表格。请重新选择尺寸。');
      if (!tablePatch.current?.([planMarkdownTableSize({ ...fixed, dataRows, columns })]))
        throw new Error('当前编辑器暂不可修改，未创建表格。');
    },
    focus() {
      if (view.current === editor && editor.dom.isConnected && canWrite()) focusMarkdownInput(editor);
    },
  };
}
