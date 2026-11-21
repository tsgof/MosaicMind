import { EditorSelection, StateEffect, StateField, Transaction, type Text } from '@codemirror/state';
import { Decoration, EditorView, type DecorationSet } from '@codemirror/view';
import { searchRegex } from './markdownRegexClient';
import type { SearchRange } from './markdownSearchQuery';
import { regexSearchLimit, type RegexSearchResult } from './markdownRegex';

const setHighlights = StateEffect.define<readonly SearchRange[]>();
export const regexSearchHighlights = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(value, transaction) {
    if (transaction.docChanged) value = Decoration.none;
    for (const effect of transaction.effects)
      if (effect.is(setHighlights)) value = Decoration.set(effect.value.map(({ from, to }) => mark.range(from, to)));
    return value;
  },
  provide: (field) => EditorView.decorations.from(field),
});
const mark = Decoration.mark({ class: 'cm-host-regex-match' });
const errors: Record<Exclude<RegexSearchResult['kind'], 'matches'>, string> = {
  invalid: '正则表达式无效。',
  zero_width: '不支持零宽匹配，请让表达式匹配实际字符。',
  limit: '超出正则查找预算，请缩小正文或收窄表达式。',
  timeout: '正则查找超时，已停止，可修改表达式重试。',
  cancelled: '',
  unavailable: '无法启动正则查找，请关闭后重试。',
};

export function regexSearchSession(view: EditorView, refresh: () => void, canAlign: () => boolean) {
  let active: { doc: Text; pattern: string; sensitive: boolean; abort: AbortController } | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let ranges: readonly SearchRange[] = [],
    message = '';
  let ready: string | null = null;
  let disposed = false;
  const highlight = (ranges: readonly SearchRange[]) => {
    if (view.state.field(regexSearchHighlights, false) !== undefined)
      view.dispatch({ effects: setHighlights.of(ranges) });
  };
  function run(pattern: string, sensitive: boolean, selectFirst: boolean) {
    if (active?.doc === view.state.doc && active.pattern === pattern && active.sensitive === sensitive) return;
    active?.abort.abort();
    clearTimeout(timer);
    const ticket = (active = { doc: view.state.doc, pattern, sensitive, abort: new AbortController() });
    ranges = [];
    ready = null;
    message = pattern ? '正在查找…' : '';
    // A CodeMirror panel updates during dispatch. Never reenter EditorView there.
    queueMicrotask(() => {
      if (!disposed && active === ticket) highlight([]);
    });
    if (!pattern) return;
    if (ticket.doc.length > regexSearchLimit.text || pattern.length > regexSearchLimit.pattern) {
      message = errors.limit;
      return;
    }
    timer = setTimeout(async () => {
      const result = await searchRegex(
        { text: ticket.doc.toString(), pattern, caseSensitive: sensitive },
        ticket.abort.signal,
      );
      if (disposed || active !== ticket || ticket.doc !== view.state.doc) return;
      message = result.kind === 'matches' ? '' : errors[result.kind];
      ranges = result.kind === 'matches' ? result.matches : [];
      ready = pattern;
      highlight(ranges);
      if (selectFirst && ranges.length && canAlign()) {
        const head = view.state.selection.main.head;
        const nearest =
          ranges.find((range) => range.from <= head && head <= range.to) ??
          ranges.find((range) => range.from >= head) ??
          ranges[0]!;
        searchSelect(view, [nearest]);
      }
      refresh();
    }, 100);
  }
  function clear() {
    active?.abort.abort();
    clearTimeout(timer);
    active = null;
    ranges = [];
    ready = null;
    message = '';
    queueMicrotask(() => {
      if (!active && view.dom.isConnected) highlight([]);
    });
  }
  return {
    run,
    clear,
    message: () => message,
    ranges: () => (active?.doc === view.state.doc && active.pattern === ready ? ranges : []),
    destroy() {
      disposed = true;
      clear();
    },
  };
}

export function searchSelect(view: EditorView, ranges: readonly SearchRange[]) {
  if (!ranges.length) return;
  view.dispatch({
    selection: EditorSelection.create(ranges.map(({ from, to }) => EditorSelection.range(from, to))),
    scrollIntoView: true,
    annotations: [Transaction.addToHistory.of(false), Transaction.userEvent.of('select.search.matches')],
  });
}
