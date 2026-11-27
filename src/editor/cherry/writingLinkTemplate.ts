import type { Command } from '@codemirror/view';
import { planMarkdownLinkTemplate } from '../../application/markdownLinkActions';
import type { DocumentSession } from '../documentSession';
import { nativeMarkdownElement } from '../markdownInputFocus';
import { sourceOffsetMapper } from '../sourceChanges';
import type { HostMarkdownPatch } from './cherryAdapter';
import { canApplyWritingFormat } from './writingFormats';

export function writingLinkTemplate(session: DocumentSession, current: () => boolean,
  patch: HostMarkdownPatch, notify: (message: string) => void): Command {
  return editor => {
    const focus = editor.dom.ownerDocument.activeElement;
    if (!current() || (focus !== editor.contentDOM && focus !== nativeMarkdownElement(editor))) return false;
    const content = session.draft.content;
    const { from, to } = editor.state.selection.main;
    if (content.format !== 'markdown' || !canApplyWritingFormat(editor.state) ||
        editor.state.doc.lineAt(from).number !== editor.state.doc.lineAt(to).number) {
      notify('请使用单一的行内选区。');
      return true;
    }
    try {
      const offset = sourceOffsetMapper(content.source, editor.state.doc);
      const change = planMarkdownLinkTemplate(content.source, offset(from), offset(to));
      if (!patch([change], { caretFromInsertion: 0, selectionEndFromInsertion: change.insert.length }))
        notify('当前编辑器不能修改正文，未插入链接模板。');
    } catch (reason) {
      notify(reason instanceof Error ? reason.message : '未插入链接模板。');
    }
    return true;
  };
}
