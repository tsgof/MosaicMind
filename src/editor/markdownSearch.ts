import { isolateHistory } from '@codemirror/commands';
import { EditorState, type Extension } from '@codemirror/state';
import { type EditorView, type Panel } from '@codemirror/view';
import { closeSearchPanel, findNext, findPrevious, getSearchQuery, openSearchPanel, replaceAll, replaceNext, search, SearchQuery, setSearchQuery } from '@codemirror/search';
import { focusMarkdownInput } from './nativeMarkdownInput';

export function literalQuery(search: string, replace = '', caseSensitive = false) {
  return new SearchQuery({ search, replace, literal: true, caseSensitive, regexp: false,
    // CodeMirror's cursor uses NFKD internally. Ordinary text search must not replace a
    // partial compatibility expansion (e.g. one letter inside a ligature) or normalize source.
    test: match => caseSensitive ? match === search : match.toLowerCase() === search.toLowerCase(),
  });
}
export function matchSummary(state: EditorState) {
  const query = getSearchQuery(state), matches: { from: number; to: number }[] = [];
  if (query.valid) {
    const cursor = query.getCursor(state);
    for (let next = cursor.next(); !next.done; next = cursor.next()) matches.push(next.value);
  }
  const selection = state.selection.main;
  return { matches, current: matches.findIndex(match => match.from === selection.from && match.to === selection.to) + 1 };
}

export function markdownSearch(canEdit: () => boolean, onClose: () => void): Extension {
  return [search({ top: true, createPanel(view): Panel {
    const dom = document.createElement('div'); dom.className = 'markdown-find'; dom.setAttribute('role', 'search'); dom.setAttribute('aria-label', '当前文档查找替换');
    let composing = false;
    dom.addEventListener('compositionstart', () => { composing = true; });
    dom.addEventListener('compositionend', () => { composing = false; });
    const field = (label: string) => {
      const input = document.createElement('textarea'); input.rows = 1; input.setAttribute('aria-label', label); input.placeholder = label;
      input.addEventListener('input', () => updateQuery()); dom.append(input); return input;
    };
    const query = field('查找文本'); query.setAttribute('main-field', 'true');
    const replacement = field('替换为');
    const caseLabel = document.createElement('label'), sensitive = document.createElement('input'); sensitive.type = 'checkbox';
    sensitive.addEventListener('change', () => updateQuery()); caseLabel.append(sensitive, '区分大小写'); dom.append(caseLabel);
    const status = document.createElement('span'); status.setAttribute('role', 'status'); dom.append(status);
    const button = (label: string, action: () => void) => {
      const element = document.createElement('button'); element.type = 'button'; element.textContent = label;
      element.addEventListener('click', () => { if (!composing && !view.compositionStarted) action(); }); dom.append(element); return element;
    };
    const previous = button('上一个', () => { findPrevious(view); });
    const next = button('下一个', () => { findNext(view); });
    const replace = button('替换当前', () => { if (canEdit()) replaceNext(view); });
    const all = button('全部替换', () => { if (canEdit() && matchSummary(view.state).matches.length) replaceAll(view); });
    button('关闭查找', () => { closeSearchPanel(view); focusMarkdownInput(view); onClose(); });
    let lastDoc = view.state.doc, lastQuery: SearchQuery | null = null, matches: { from: number; to: number }[] = [];
    function updateQuery() {
      view.dispatch({ effects: setSearchQuery.of(literalQuery(query.value, replacement.value, sensitive.checked)) });
    }
    function refresh() {
      const currentQuery = getSearchQuery(view.state);
      if (lastDoc !== view.state.doc || lastQuery !== currentQuery) {
        lastDoc = view.state.doc; lastQuery = currentQuery;
        matches = matchSummary(view.state).matches;
      }
      if (document.activeElement !== query) query.value = currentQuery.search;
      if (document.activeElement !== replacement) replacement.value = currentQuery.replace;
      sensitive.checked = currentQuery.caseSensitive;
      const range = view.state.selection.main;
      const current = matches.findIndex(match => match.from === range.from && match.to === range.to) + 1;
      status.textContent = currentQuery.search ? `${current} / ${matches.length} 项匹配` : '输入普通文本查找';
      previous.disabled = next.disabled = !matches.length;
      replace.disabled = !canEdit() || !current;
      all.disabled = !canEdit() || !matches.length;
      all.textContent = `全部替换（${matches.length} 项）`;
      replacement.disabled = !canEdit();
    }
    dom.addEventListener('keydown', event => {
      if (event.isComposing || composing || view.compositionStarted || event.keyCode === 229) return;
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); closeSearchPanel(view); focusMarkdownInput(view); onClose(); }
      else if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); findNext(view); }
      else if ((event.ctrlKey || event.metaKey) && ['f', 'h'].includes(event.key.toLowerCase())) {
        event.preventDefault(); event.stopPropagation(); (event.key.toLowerCase() === 'h' ? replacement : query).focus();
      }
    });
    return { dom, top: true, mount: refresh, update() { refresh(); } };
  } }), EditorState.transactionExtender.of(transaction => transaction.docChanged && transaction.isUserEvent('input.replace') ? { annotations: isolateHistory.of('full') } : null)];
}

export function showMarkdownSearch(view: EditorView, replace: boolean) {
  if (view.compositionStarted) return;
  openSearchPanel(view);
  if (replace) view.dom.querySelector<HTMLTextAreaElement>('[aria-label="替换为"]')?.focus();
}
