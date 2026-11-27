import { planMarkdownFormulaTemplate } from '../../application/markdownFormulaTemplate';
import { focusMarkdownInput } from '../markdownInputFocus';
import { sourceOffsetMapper } from '../sourceChanges';
import type { CherryEditorPanelModel } from './CherryEditorPanel';

export function prepareWritingFormulaTemplate(model: CherryEditorPanelModel) {
  const { view, store, canEdit, composing, tablePatch } = model;
  const editor = view.current, session = store.getState().session, content = session?.draft.content;
  const writable = () => editor && canEdit.current && !composing.current && !editor.state.readOnly && !editor.compositionStarted &&
    !session?.composing && !store.getState().closing && !editor.dom.ownerDocument.querySelector('dialog[open],[role="dialog"][aria-modal="true"]');
  if (!editor || !session || content?.format !== 'markdown' || !writable()) throw new Error('当前不能插入公式模板。');
  const selection = editor.state.selection, version = session.localVersion;
  if (selection.ranges.length !== 1) throw new Error('请选择一个光标或选区，再插入公式模板。');
  const offset = sourceOffsetMapper(content.source, editor.state.doc);
  const fixed = { source: content.source, eol: content.textFormat.eol, anchor: offset(selection.main.anchor), head: offset(selection.main.head) };
  return {
    apply(templateId: string) {
      if (!writable() || view.current !== editor || store.getState().session !== session || session.localVersion !== version ||
          session.draft.content !== content || !editor.state.selection.eq(selection))
        throw new Error('正文或选区已变化，未插入公式。请重新打开模板。');
      const { patch, ...effect } = planMarkdownFormulaTemplate({ ...fixed, templateId });
      if (!tablePatch.current?.([patch], effect)) throw new Error('当前编辑器不能修改正文，未插入公式。');
    },
    focus() { if (writable() && view.current === editor && editor.dom.isConnected) focusMarkdownInput(editor); },
  };
}
