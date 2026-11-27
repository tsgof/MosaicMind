import { isolateHistory } from '@codemirror/commands';
import { EditorState, Transaction, type Extension, type Text } from '@codemirror/state';
import { type EditorView, type Panel } from '@codemirror/view';
import {
  closeSearchPanel,
  findNext,
  findPrevious,
  getSearchQuery,
  openSearchPanel,
  replaceAll,
  replaceNext,
  search,
  searchPanelOpen,
  setSearchQuery,
  type SearchQuery,
} from '@codemirror/search';
import { focusMarkdownInput, nativeMarkdownElement } from './markdownInputFocus';
import { literalMatches, literalQuery, searchSelectionLimit, type SearchRange } from './markdownSearchQuery';
import { createSearchPanelUI } from './markdownSearchPanelUI';
import { regexSearchHighlights, regexSearchSession, searchSelect } from './markdownRegexSession';
import { searchRegex } from './markdownRegexClient';
import { regexSearchLimit } from './markdownRegex';
export { literalQuery, matchSummary } from './markdownSearchQuery';

const panels = new WeakMap<EditorView, { focus(replace: boolean): void; close(): void; navigate(forward: boolean): void }>();
const regexOptions = new WeakMap<EditorView, { text: string; caseSensitive: boolean }>();
const repeats = new WeakMap<EditorView, AbortController>();

function navigateRanges(view: EditorView, found: readonly SearchRange[], forward: boolean) {
  const { from, to } = view.state.selection.main;
  let match = forward ? (found.find(candidate => candidate.from >= to) ?? found[0]) : found.at(-1);
  if (!forward) for (let i = found.length - 1; i >= 0; i--) {
    const candidate = found[i];
    if (candidate && candidate.to <= from) { match = candidate; break; }
  }
  if (match) searchSelect(view, [match]);
}

export function markdownSearch(
  canEdit: () => boolean,
  onClose: () => void,
  bodyComposing: () => boolean = () => false,
): Extension {
  return [
    regexSearchHighlights,
    search({
      top: true,
      createPanel(view): Panel {
        const ui = createSearchPanelUI(view.dom.ownerDocument);
        const { dom, query, replacement } = ui;
        let composing = false,
          expanded = false,
          feedback = '';
        let regex = regexOptions.get(view),
          cachedDoc: Text | undefined,
          cachedQuery: SearchQuery | undefined,
          cachedMatches: readonly SearchRange[] = [];
        const regexRun = regexSearchSession(
          view,
          refresh,
          () => !blocked() && dom.contains(dom.ownerDocument.activeElement),
        );
        const blocked = () => composing || bodyComposing() || view.compositionStarted;
        const writable = () =>
          canEdit() &&
          !view.state.readOnly &&
          !view.dom.ownerDocument.querySelector('dialog[open],[role="dialog"][aria-modal="true"]');
        const compatible = () => nativeMarkdownElement(view) !== null;
        const literal = () => getSearchQuery(view.state);
        let lastSearch = '';
        function alignLiteral() {
          if (blocked()) return;
          const head = view.state.selection.main.head,
            found = matches();
          const nearest =
            found.find((range) => range.from <= head && head <= range.to) ??
            found.find((range) => range.from >= head) ??
            found[0];
          if (nearest) searchSelect(view, [nearest]);
        }
        function matches() {
          if (regex) return regexRun.ranges();
          const currentQuery = literal();
          if (cachedDoc !== view.state.doc || cachedQuery !== currentQuery) {
            cachedDoc = view.state.doc;
            cachedQuery = currentQuery;
            cachedMatches = literalMatches(view.state, currentQuery);
          }
          return cachedMatches;
        }
        function refresh() {
          const currentQuery = literal();
          if (regex) regexRun.run(regex.text, regex.caseSensitive, false);
          if (!composing && dom.ownerDocument.activeElement !== query) query.value = regex?.text ?? currentQuery.search;
          if (!composing && dom.ownerDocument.activeElement !== replacement) replacement.value = currentQuery.replace;
          ui.setPressed(ui.sensitive, regex?.caseSensitive ?? currentQuery.caseSensitive);
          ui.setPressed(ui.whole, currentQuery.wholeWord);
          ui.setPressed(ui.regex, !!regex);
          ui.whole.setAttribute('aria-disabled', String(!!regex));
          const found = matches(),
            selection = view.state.selection.main;
          const current = found.findIndex((match) => match.from === selection.from && match.to === selection.to) + 1;
          ui.counter.textContent = `${current}/${found.length}`;
          ui.counter.classList.toggle('is-active', !!found.length);
          const message = regexRun.message() || feedback;
          ui.whole.title = regex ? '正则模式不使用全字选项' : '全字匹配：标点或空白分隔，不自动切分中文';
          ui.feedback.hidden = !message;
          ui.feedback.textContent = message;
          ui.status.textContent = message || `${current} / ${found.length} 项匹配`;
          ui.previous.disabled = ui.next.disabled = !found.length;
          ui.replace.disabled = !writable() || !current;
          ui.replaceAll.disabled = !writable() || !found.length;
          ui.identify(ui.replaceAll, `全部替换（${found.length} 项）`);
          ui.selectAll.disabled = !found.length;
          ui.selectAll.classList.toggle('is-unavailable', !found.length);
          ui.replace.classList.toggle('is-unavailable', ui.replace.disabled);
          ui.replaceAll.classList.toggle('is-unavailable', ui.replaceAll.disabled);
          const reason = compatible()
            ? '兼容输入只有一个选区；请切换到标准输入。'
            : !writable()
              ? '当前不可编辑。'
              : found.length > searchSelectionLimit
                ? `最多选择 ${searchSelectionLimit} 项，请缩小范围。`
                : '';
          ui.selectAll.title = reason || '选中全部匹配';
          ui.selectAll.setAttribute('aria-disabled', String(!!reason));
          replacement.disabled = !writable();
          ui.refreshFields();
        }
        function setQuery(
          caseSensitive = regex?.caseSensitive ?? literal().caseSensitive,
          wholeWord = literal().wholeWord,
        ) {
          feedback = '';
          const identity = JSON.stringify([query.value, caseSensitive, wholeWord, !!regex]);
          const changedQuery = lastSearch !== identity;
          lastSearch = identity;
          if (regex) {
            regex = { text: query.value, caseSensitive };
            regexOptions.set(view, regex);
            // Clear CM's native highlighter; only the worker's bounded ranges are drawn in regex mode.
            regexRun.run(regex.text, caseSensitive, changedQuery);
          }
          view.dispatch({
            effects: setSearchQuery.of(
              literalQuery(regex ? '' : query.value, replacement.value, caseSensitive, wholeWord),
            ),
          });
          if (!regex && changedQuery) alignLiteral();
          refresh();
        }
        function navigate(forward: boolean) {
          if (!regex) {
            (forward ? findNext : findPrevious)(view);
            return;
          }
          navigateRanges(view, matches(), forward);
        }
        function change(all: boolean) {
          if (!writable() || blocked()) return;
          if (!regex) {
            (all ? replaceAll : replaceNext)(view);
            return;
          }
          const found = matches(),
            current = view.state.selection.main;
          const targets = all ? found : found.filter((match) => match.from === current.from && match.to === current.to);
          if (!targets.length) return;
          // Fixed worker query and unchanged CM Text checked by ranges(); one native source-history transaction.
          view.dispatch({
            changes: targets.map((range) => ({ ...range, insert: replacement.value })),
            annotations: [isolateHistory.of('full'), Transaction.userEvent.of('input.replace')],
          });
        }
        const close = () => {
          closeSearchPanel(view);
          focusMarkdownInput(view);
          onClose();
        };
        function setExpanded(next: boolean, focus = true) {
          expanded = next;
          ui.setExpanded(next);
          if (focus) (next && !replacement.disabled ? replacement : query).focus();
        }
        const focus = (replace: boolean) => {
          if (replace) {
            setExpanded(true);
            if (!replacement.disabled) replacement.select();
          } else {
            query.focus();
            query.select();
          }
        };
        panels.set(view, { focus, close, navigate });
        const bind = (button: HTMLButtonElement, run: () => void) =>
          button.addEventListener('click', () => {
            if (!blocked()) run();
          });
        bind(ui.expand, () => setExpanded(!expanded));
        bind(ui.clear, () => {
          query.value = '';
          setQuery();
          query.focus();
        });
        bind(ui.clearReplacement, () => {
          replacement.value = '';
          setQuery();
          replacement.focus();
        });
        bind(ui.sensitive, () => setQuery(!(regex?.caseSensitive ?? literal().caseSensitive)));
        bind(ui.whole, () => {
          if (!regex) setQuery(literal().caseSensitive, !literal().wholeWord);
        });
        bind(ui.regex, () => {
          if (regex) {
            regexOptions.delete(view);
            regex = undefined;
            regexRun.clear();
          } else {
            regex = { text: query.value, caseSensitive: literal().caseSensitive };
          }
          setQuery();
        });
        bind(ui.previous, () => navigate(false));
        bind(ui.next, () => navigate(true));
        bind(ui.replace, () => change(false));
        bind(ui.replaceAll, () => change(true));
        bind(ui.selectAll, () => {
          const found = matches();
          if (
            ui.selectAll.getAttribute('aria-disabled') === 'true' ||
            compatible() ||
            !writable() ||
            found.length > searchSelectionLimit
          ) {
            feedback = ui.selectAll.title;
            refresh();
            return;
          }
          if (!found.length) return;
          close();
          searchSelect(view, found);
        });
        dom.addEventListener('compositionstart', () => {
          composing = true;
        });
        dom.addEventListener('compositionend', () => {
          composing = false;
          setQuery();
        });
        for (const field of [query, replacement])
          field.addEventListener('input', () => {
            if (!blocked()) setQuery();
          });
        dom.addEventListener('keydown', (event) => {
          if (event.isComposing || blocked() || event.keyCode === 229) return;
          if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            close();
          } else if (event.key === 'Enter' && !event.shiftKey && event.target === query) {
            event.preventDefault();
            navigate(true);
          } else if (event.key === 'Enter' && !event.shiftKey && event.target === replacement) {
            event.preventDefault();
            change(false);
          }
        });
        return {
          dom,
          top: true,
          mount() {
            setExpanded(false, false);
            refresh();
          },
          update: refresh,
          destroy() {
            panels.delete(view);
            regexRun.destroy();
          },
        };
      },
    }),
    EditorState.transactionExtender.of((transaction) =>
      transaction.docChanged && transaction.isUserEvent('input.replace')
        ? { annotations: isolateHistory.of('full') }
        : null,
    ),
  ];
}

export function showMarkdownSearch(view: EditorView, replace: boolean, toggle = false) {
  if (view.compositionStarted) return;
  repeats.get(view)?.abort();
  const panel = panels.get(view);
  if (searchPanelOpen(view.state) && panel) {
    if (toggle && !replace) panel.close();
    else panel.focus(replace);
    return;
  }
  openSearchPanel(view);
  panels.get(view)?.focus(replace);
}

export function repeatMarkdownSearch(view: EditorView, forward: boolean, current: () => boolean) {
  const focused = view.dom.ownerDocument.activeElement;
  const available = () => current() && !view.compositionStarted && view.dom.isConnected &&
    focused === view.dom.ownerDocument.activeElement &&
    (focused === view.contentDOM || focused === nativeMarkdownElement(view));
  if (!available()) return false;

  const query = regexOptions.get(view);
  if (!(query ? query.text : getSearchQuery(view.state).search)) {
    showMarkdownSearch(view, false);
  } else if (!query) {
    (forward ? findNext : findPrevious)(view);
  } else if (searchPanelOpen(view.state)) {
    panels.get(view)?.navigate(forward);
  } else {
    const { doc, selection } = view.state;
    if (doc.length > regexSearchLimit.text || query.text.length > regexSearchLimit.pattern) return true;
    repeats.get(view)?.abort();
    const job = new AbortController();
    repeats.set(view, job);
    const cancel = () => job.abort();
    focused?.addEventListener('blur', cancel, { once: true });
    void searchRegex({ text: doc.toString(), pattern: query.text, caseSensitive: query.caseSensitive }, job.signal)
      .then(result => {
        if (result.kind === 'matches' && !job.signal.aborted && available() && !searchPanelOpen(view.state) &&
            regexOptions.get(view) === query && view.state.doc === doc && view.state.selection.eq(selection)) {
          navigateRanges(view, result.matches, forward);
        }
      }).finally(() => {
        focused?.removeEventListener('blur', cancel);
        if (repeats.get(view) === job) repeats.delete(view);
      });
  }
  return true;
}
