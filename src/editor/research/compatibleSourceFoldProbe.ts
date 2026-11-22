import { projectedSourcePointer } from '../cherry/sourceHeadingFold';
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { foldEffect, foldedRanges, foldGutter, foldKeymap, foldNodeProp, unfoldEffect } from '@codemirror/language';
import { EditorState, Transaction } from '@codemirror/state';
import { drawSelection, EditorView, keymap, lineNumbers } from '@codemirror/view';
import { liveInputRange } from '../markdownLive';
import { focusMarkdownInput, nativeMarkdownInput } from '../nativeMarkdownInput';
import { markdownSearch, showMarkdownSearch } from '../markdownSearch';

/** Research fixture only. Use the native live-input bridge for a source view,
 * without enabling live Markdown decorations or registering it in the workbench. */
export function mountCompatibleSourceFoldProbe(root: HTMLElement, source: string, boundary = root) {
  let composing = false;
  let pending: ReturnType<typeof setTimeout> | undefined;
  const start = () => {
    clearTimeout(pending);
    composing = true;
    root.toggleAttribute('data-w06-composing', true);
  };
  const end = () => {
    pending = setTimeout(() => {
      composing = false;
      root.removeAttribute('data-w06-composing');
    }, 0);
  };
  // Keep focus in the native input if the user tries a gutter, ellipsis or
  // search action during composition. Do not consume candidate input events.
  const protect = (event: Event) => {
    if (composing && event.target instanceof Element && !event.target.closest('.markdown-native-input')) {
      event.preventDefault();
      event.stopPropagation();
    }
  };
  const keepNativeFocus = (event: MouseEvent) => {
    if (
      root.querySelector('.markdown-native-input:focus') &&
      event.target instanceof Element &&
      event.target.closest('.cm-foldGutter,.cm-foldPlaceholder')
    )
      event.preventDefault();
  };
  boundary.addEventListener('mousedown', keepNativeFocus, true);
  boundary.addEventListener('compositionstart', start, true);
  boundary.addEventListener('compositionend', end);
  boundary.addEventListener('pointerdown', protect, true);
  boundary.addEventListener('click', protect, true);

  const view = new EditorView({
    doc: source,
    parent: root,
    extensions: [
      // Keep the Markdown language's heading section service; turn off other
      // syntax nodes' built-in folds for this intentionally narrow probe.
      markdown({
        base: markdownLanguage,
        extensions: [{ props: [foldNodeProp.add(() => () => null)] }],
        addKeymap: false,
      }),
      foldGutter(),
      lineNumbers(),
      history(),
      drawSelection(),
      EditorView.lineWrapping,
      keymap.of([...foldKeymap, ...historyKeymap, ...defaultKeymap]),
      markdownSearch(
        () => false,
        () => focusMarkdownInput(view),
        () => composing,
      ),
      nativeMarkdownInput(
        () => true,
        () => true,
        () => composing,
        true,
      ),
      EditorState.transactionFilter.of((tr) => {
        if (composing && tr.effects.some((effect) => effect.is(foldEffect) || effect.is(unfoldEffect))) return [];
        if (!tr.docChanged) return tr;
        const effects: ReturnType<typeof unfoldEffect.of>[] = [];
        tr.changes.iterChangedRanges((from, to) => {
          foldedRanges(tr.startState).between(from, to, (start, end) => {
            if (from < end && start < to) effects.push(unfoldEffect.of({ from: start, to: end }));
          });
        });
        // A command touching hidden source must reveal it first; the first
        // press does not delete or rewrite unseen text.
        return effects.length ? { effects, annotations: Transaction.addToHistory.of(false) } : tr;
      }),
      EditorState.transactionExtender.of((tr) => {
        if (!tr.selection && !tr.effects.some((effect) => effect.is(foldEffect))) return null;
        const { from, to } = liveInputRange(tr.state);
        const effects: ReturnType<typeof unfoldEffect.of>[] = [];
        foldedRanges(tr.state).between(from, to, (start, end) => {
          if (from < end && start < to) effects.push(unfoldEffect.of({ from: start, to: end }));
        });
        // Never hand a textarea a window containing collapsed text, even if
        // the selection crosses a fold but neither endpoint is inside it.
        return effects.length ? { effects } : null;
      }),
      EditorView.theme({
        '&': { height: '100%', color: 'var(--text)' },
        '.cm-scroller': { font: '15px/1.8 Consolas, "Microsoft YaHei", monospace' },
        '.cm-content': { padding: '16px 0 80px' },
        '.cm-line': { padding: '0 2px' },
        '.cm-native-source-line': { color: 'transparent', overflow: 'hidden' },
        '.cm-native-source-line .cm-foldPlaceholder': { position: 'relative', zIndex: '3' },
        '[data-w06-composing] & .cm-native-source-line .cm-foldPlaceholder': { visibility: 'hidden' },
        '.cm-gutters': { background: 'transparent', color: 'var(--muted)' },
      }),
    ],
  });
  const stopPointer = projectedSourcePointer(view, () => true, () => composing);
  return {
    source: () => view.state.doc.toString(),
    selection: () => view.state.selection.main.toJSON(),
    select: (anchor: number, head = anchor) => view.dispatch({ selection: { anchor, head }, scrollIntoView: true }),
    find: () => {
      if (!composing) showMarkdownSearch(view, false, true);
    },
    focus: () => focusMarkdownInput(view),
    destroy() {
      stopPointer();
      clearTimeout(pending);
      root.removeAttribute('data-w06-composing');
      boundary.removeEventListener('mousedown', keepNativeFocus, true);
      boundary.removeEventListener('compositionstart', start, true);
      boundary.removeEventListener('compositionend', end);
      boundary.removeEventListener('pointerdown', protect, true);
      boundary.removeEventListener('click', protect, true);
      view.destroy();
    },
  };
}
