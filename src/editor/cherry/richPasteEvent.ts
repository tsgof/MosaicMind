import { EditorSelection, Transaction } from '@codemirror/state';
import { isolateHistory } from '@codemirror/commands';
import type { EditorView } from '@codemirror/view';
import type { ClipboardEvent } from 'react';
import type { WorkspaceStore } from '../../state/workspace';
import { planRichPaste } from '../richPaste';

export function receiveRichPaste(event: ClipboardEvent, options: {
  view: EditorView | null; store: WorkspaceStore; editable: boolean; composing: boolean; plain: boolean; notice(message: string): void;
}) {
  const target = event.target as HTMLElement, { view, store, notice } = options;
  if (!target.closest('.markdown-source') || !target.matches('textarea.markdown-native-input,.cm-content,.cm-content *')) return false;
  const html = event.clipboardData.getData?.('text/html');
  if (!html || options.plain) return false;
  event.preventDefault(); event.stopPropagation();
  if (options.composing || view?.compositionStarted || store.getState().session?.composing) { notice('请完成当前候选输入后再粘贴富内容。'); return true; }
  const session = store.getState().session;
  if (!view || !session || !options.editable || view.state.readOnly || store.getState().closing ||
    document.querySelector('dialog[open],[role="dialog"][aria-modal="true"]')) { notice('当前正文不可编辑，请关闭弹窗或返回编辑模式后粘贴。'); return true; }
  if (session.draft.content.format !== 'markdown') return true;
  if (session.draft.content.source.replace(/\r\n|\r/g, '\n') !== view.state.doc.toString()) { notice('粘贴会话已变化，请在当前文档重新粘贴。'); return true; }
  if (view.state.selection.ranges.length !== 1) { notice('富内容粘贴仅支持一个选区，请先收起多光标。'); return true; }
  // The textarea owns its native selection; synchronize it before capturing offsets.
  if (target.matches('textarea.markdown-native-input')) target.dispatchEvent(new Event('select'));
  const source = session.draft.content.source, range = view.state.selection.main;
  const extras = [...source.matchAll(/\r\n/g)].map((match, index) => match.index - index);
  const offset = (n: number) => n + extras.filter(position => position < n).length;
  try {
    const { patches, warnings } = planRichPaste({ source, from: offset(range.from), to: offset(range.to), html, eol: session.draft.content.textFormat.eol });
    const insert = patches[0]!.insert.replace(/\r\n/g, '\n');
    view.dispatch({ changes: { from: range.from, to: range.to, insert }, selection: EditorSelection.cursor(range.from + insert.length),
      scrollIntoView: true, annotations: [isolateHistory.of('full'), Transaction.userEvent.of('input.paste')] });
    notice('已将富内容转为 Markdown，可一次撤销。' + warnings.join(''));
  } catch (reason) { notice(reason instanceof Error ? reason.message : '富内容转换失败，请使用 Ctrl+Shift+V 粘贴纯文本。'); }
  return true;
}
