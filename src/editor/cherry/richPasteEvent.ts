import type { EditorView } from '@codemirror/view';
import type { ClipboardEvent } from 'react';
import { validateSourcePatches, type SourcePatch } from '../../application/markdownPatch';
import type { WorkspaceStore } from '../../state/workspace';
import type { DocumentSession } from '../documentSession';
import { nativeMarkdownElement } from '../markdownInputFocus';
import { liveInputRange } from '../markdownLive';
import { planRichPaste } from '../richPaste';

export type RichPastePatch = (patch: SourcePatch, select: boolean) => boolean;
export type PasteFormat = 'text' | 'md';
export type ActivePaste = {
  view: EditorView;
  session: DocumentSession;
  version: number;
  doc: EditorView['state']['doc'];
  from: number;
  selection: EditorView['state']['selection'];
  variants: Record<PasteFormat, string>;
  format: PasteFormat;
};
type PasteContext = {
  view: EditorView | null;
  store: WorkspaceStore;
  editable: boolean;
  composing: boolean;
  patch: RichPastePatch | null;
};
const modal = 'dialog[open],[role="dialog"][aria-modal="true"]';
const normalizeBreaks = (text: string) => text.replace(/\r\n|\r/g, '\n');

export function pasteSession({ view, store, editable, composing }: PasteContext) {
  const { session, closing } = store.getState();
  return view &&
    editable &&
    !view.state.readOnly &&
    !closing &&
    !composing &&
    !view.compositionStarted &&
    session &&
    !session.composing &&
    !view.dom.ownerDocument.querySelector(modal)
    ? session
    : null;
}

function capture(
  view: EditorView,
  session: DocumentSession,
  from: number,
  variants: ActivePaste['variants'],
  format: PasteFormat,
): ActivePaste {
  return {
    view,
    session,
    version: session.localVersion,
    doc: view.state.doc,
    from,
    selection: view.state.selection,
    variants,
    format,
  };
}

export function pasteIsCurrent(paste: ActivePaste, context: PasteContext) {
  const { view, session, doc, version, from, variants, format } = paste;
  if (
    view !== context.view ||
    !view.dom.isConnected ||
    pasteSession(context) !== session ||
    session.localVersion !== version ||
    view.state.doc !== doc ||
    session.draft.content.format !== 'markdown'
  )
    return false;
  const expected = variants[format];
  if (!session.draft.content.source.startsWith(expected, from)) return false;
  const { ranges, main } = view.state.selection;
  if (ranges.length !== 1 || !view.state.selection.eq(paste.selection)) return false;
  const input = nativeMarkdownElement(view);
  const inputFrom = input?.closest('.cm-native-live') ? liveInputRange(view.state).from : 0;
  return (
    !input ||
    (inputFrom + input.selectionStart === main.from &&
      inputFrom + input.selectionEnd === main.to &&
      input.selectionDirection !== 'backward')
  );
}

export function switchRichPaste(paste: ActivePaste, format: PasteFormat, context: PasteContext): ActivePaste | null {
  if (!pasteIsCurrent(paste, context) || !context.patch) return null;
  if (paste.format === format) return paste;
  const { from, variants, session, view } = paste,
    expected = variants[paste.format];
  try {
    if (!context.patch({ from, to: from + expected.length, expected, insert: variants[format] }, true)) return null;
    return capture(view, session, from, variants, format);
  } catch {
    return null;
  }
}

export function receiveRichPaste(
  event: ClipboardEvent,
  context: PasteContext & {
    plain: boolean;
    notice(message: string): void;
    show(paste: ActivePaste | null): void;
  },
) {
  const target = event.target as HTMLElement,
    { view, store, notice, show, patch } = context;
  if (!view?.dom.contains(target) || !target.matches('textarea.markdown-native-input,.cm-content,.cm-content *'))
    return false;
  show(null);
  const html = event.clipboardData.getData?.('text/html');
  if (!html || context.plain) return false;
  event.preventDefault();
  event.stopPropagation();
  if (context.composing || view.compositionStarted || store.getState().session?.composing) {
    notice('请完成当前候选输入后再粘贴富内容。');
    return true;
  }
  const session = pasteSession(context);
  if (!session || !patch) {
    notice('当前正文不可编辑，请关闭弹窗或返回编辑模式后粘贴。');
    return true;
  }
  if (session.draft.content.format !== 'markdown') return true;
  const {
    source,
    textFormat: { eol },
  } = session.draft.content;
  if (normalizeBreaks(source) !== view.state.doc.toString()) {
    notice('粘贴会话已变化，请在当前文档重新粘贴。');
    return true;
  }
  if (view.state.selection.ranges.length !== 1) {
    notice('富内容粘贴仅支持一个选区，请先收起多光标。');
    return true;
  }
  // The textarea owns its native selection; synchronize it before capturing offsets.
  if (target.matches('textarea.markdown-native-input')) target.dispatchEvent(new Event('select'));
  const range = view.state.selection.main;
  const extras = [...source.matchAll(/\r\n/g)].map((match, index) => match.index - index);
  const sourceAt = (n: number) => n + extras.filter((position) => position < n).length;
  try {
    const {
      patches: [change],
      warnings,
    } = planRichPaste({ source, from: sourceAt(range.from), to: sourceAt(range.to), html, eol });
    if (!change) throw new Error('无法转换本次粘贴。');
    const plain = event.clipboardData.getData?.('text/plain') ?? '';
    let text: string | undefined;
    if (plain.length <= 262144 && plain.trim()) {
      const insert = normalizeBreaks(plain).replace(/\n/g, eol === 'crlf' ? '\r\n' : '\n');
      if (insert.length <= 262144 && insert.trim() !== change.insert.trim()) {
        try {
          validateSourcePatches(source, [{ ...change, insert }]);
          text = insert;
        } catch {
          /* Keep the valid Markdown result. */
        }
      }
    }
    if (!patch(change, text !== undefined)) {
      notice('粘贴会话已变化，请在当前文档重新粘贴。');
      return true;
    }
    if (text !== undefined) show(capture(view, session, change.from, { md: change.insert, text }, 'md'));
    notice('已将富内容转为 Markdown，可一次撤销。' + warnings.join(''));
  } catch (reason) {
    notice(reason instanceof Error ? reason.message : '富内容转换失败，请使用 Ctrl+Shift+V 粘贴纯文本。');
  }
  return true;
}
