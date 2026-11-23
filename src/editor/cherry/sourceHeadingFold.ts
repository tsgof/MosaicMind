import { sourceFoldAccessibility } from './sourceFoldAccessibility';
import { foldable, foldEffect, foldedRanges, foldGutter, foldKeymap, foldNodeProp, unfoldEffect } from '@codemirror/language';
import { EditorState, Transaction, type Text } from '@codemirror/state';
import { EditorView, ViewPlugin, keymap, lineNumbers } from '@codemirror/view';
import { liveInputRange } from '../markdownLive';
import { focusMarkdownInput, nativeMarkdownInput } from '../nativeMarkdownInput';

export const sourceFoldView = (mode: string) => mode === 'source' || mode === 'split';
const foldDisplay = [foldGutter(), lineNumbers(), keymap.of(foldKeymap)];
const regularDisplay = lineNumbers();
export const sourceLineDisplay = (mode: string) => sourceFoldView(mode) ? foldDisplay : regularDisplay;
// Reuse the Cherry/CodeMirror gutter and parser-backed block ranges. Do not
// add folds for arbitrary multiline paragraphs or raw HTML in the host.
const blockTypes = new Set(['FencedCode', 'Blockquote', 'ListItem', 'Table']);
export const sourceFoldSyntax = [{ props: [foldNodeProp.add(type => {
  if (!type.is('Block') && type.name !== 'Table') return undefined;
  if (!blockTypes.has(type.name)) return () => null;
  return (node, state) => {
    const from = state.doc.lineAt(node.from).to;
    return from < node.to ? { from, to: node.to } : null;
  };
})] }];

const foldCandidates = new WeakMap<Text, boolean>();
function hasFoldCandidate(doc: Text) {
  const cached = foldCandidates.get(doc);
  if (cached !== undefined) return cached;
  // This only selects the native input layout. Lezer decides what can fold;
  // favor false positives for nested containers and optional table pipes.
  const lines = doc.iterLines();
  let found = false;
  while (!lines.next().done) {
    if (/(?:^|[\s>])(?:#{1,6}(?:[ \t]|$)|`{3,}|~{3,}|[-+*][ \t]|\d{1,9}[.)][ \t])|^[\s>]*(?:=+|-+)[ \t]*$|^[ \t]*>|^[ \t>]*\|?[ \t]*:?-+:?[ \t]*\|/u.test(lines.value)) { found = true; break; }
  }
  foldCandidates.set(doc, found);
  return found;
}

// Keep the native paragraph window (including soft lines and IME commits).
// When that window starts on a fold marker, project only selected lines so
// the textarea cannot hide the gutter for a fence, quote, list item or table.
function sourceInputRange(state: EditorState) {
  const window = liveInputRange(state), first = state.doc.lineAt(window.from);
  if (window.to <= first.to || !foldable(state, first.from, first.to)) return window;
  const ranges = state.selection.ranges;
  return { from: state.doc.lineAt(ranges[0]!.from).from, to: state.doc.lineAt(ranges.at(-1)!.to).to };
}

export function workbenchNativeInput(wrap: () => boolean, mode: () => string, composing: () => boolean) {
  return nativeMarkdownInput(wrap, state => mode() === 'live' || sourceFoldView(mode()) && hasFoldCandidate(state.doc), composing, () => sourceFoldView(mode()),
    state => sourceFoldView(mode()) ? sourceInputRange(state) : liveInputRange(state));
}

export function sourceFoldProtection(active: () => boolean, composing: () => boolean, boundary: () => HTMLElement | null) {
  return [
    sourceFoldAccessibility(active),
    ViewPlugin.define(view => {
      const projected = () => active() && view.dom.classList.contains('cm-native-live');
      const stopPointer = projectedSourcePointer(view, projected, composing);
      const events = new AbortController();
      const scope = boundary() ?? view.dom;
      const keepFocus = (event: MouseEvent) => {
        if (projected() && view.dom.querySelector('.markdown-native-input:focus') && event.target instanceof Element &&
          event.target.closest('.cm-foldGutter,.cm-foldPlaceholder')) event.preventDefault();
      };
      const protect = (event: Event) => {
        if (active() && composing() && event.target instanceof Element && event.target.closest('.cm-foldGutter,.cm-foldPlaceholder,.cm-search')) {
          // WebView2 can end preedit before forwarding the mouse press to DOM.
          // Discard that buffered completion when this fold gesture is blocked.
          if (event.type === 'pointerdown' && event.target.closest('.cm-foldGutter,.cm-foldPlaceholder'))
            view.dom.querySelector('.markdown-native-input:focus')?.dispatchEvent(new Event('markdown-cancel-fold-preedit'));
          event.preventDefault(); event.stopPropagation();
        }
      };
      scope.addEventListener('mousedown', keepFocus, { capture: true, signal: events.signal });
      for (const type of ['pointerdown', 'click']) scope.addEventListener(type, protect, { capture: true, signal: events.signal });
      return { destroy() { stopPointer(); events.abort(); } };
    }),
    EditorState.transactionFilter.of(tr => {
      if (!active()) return tr;
      if (composing() && tr.effects.some(effect => effect.is(foldEffect) || effect.is(unfoldEffect))) return [];
      if (!tr.docChanged) return tr;
      const effects: ReturnType<typeof unfoldEffect.of>[] = [];
      tr.changes.iterChangedRanges((from, to) => {
        foldedRanges(tr.startState).between(from, to, (start, end) => {
          if (from < end && start < to) effects.push(unfoldEffect.of({ from: start, to: end }));
        });
      });
      // Edits must not silently replace hidden text. Undo and
      // validated host patches keep their normal (atomic) write semantics.
      if (effects.length && (tr.isUserEvent('delete') || tr.isUserEvent('input') || tr.isUserEvent('move.drop')))
        return { effects, annotations: Transaction.addToHistory.of(false) };
      return tr;
    }),
    EditorState.transactionExtender.of(tr => {
      if (!active() || (!tr.selection && !tr.docChanged && !tr.effects.length)) return null;
      const effects: ReturnType<typeof unfoldEffect.of>[] = [];
      for (const { from, to } of [...tr.state.selection.ranges, sourceInputRange(tr.state)]) {
        foldedRanges(tr.state).between(from, to, (start, end) => {
          if (from < end && start < to) effects.push(unfoldEffect.of({ from: start, to: end }));
        });
      }
      return effects.length ? { effects } : null;
    }),
    EditorView.theme({
      '.cm-native-source-line': { color: 'transparent', overflow: 'hidden' },
      '.cm-native-source-line .cm-foldPlaceholder': { position: 'relative', zIndex: '3' },
      '[data-w06-composing] & .cm-native-source-line .cm-foldPlaceholder': { visibility: 'hidden' },
    }),
  ];
}

export function projectedSourcePointer(view: EditorView, active: () => boolean, composing: () => boolean) {
  // Keep the real text input focused when a basic pointer selection starts on
  // the source projection. Focusing CodeMirror's readonly content first can
  // leave Chromium sending keydown but no editing events to the textarea.
  const root = view.dom, owner = root.ownerDocument;
  let pointer: { anchor: number; x: number; y: number } | null = null;
  const selectPointer = (anchor: number, head: number) =>
    view.dispatch({
      selection: { anchor, head },
      annotations: Transaction.addToHistory.of(false),
    });
  const keepProjectedInput = (event: MouseEvent) => {
    if (
      !active() || composing() ||
      event.button !== 0 ||
      event.detail !== 1 ||
      event.altKey ||
      event.metaKey ||
      event.ctrlKey ||
      !(event.target instanceof Element) ||
      !view.contentDOM.contains(event.target) ||
      event.target.closest('.cm-foldPlaceholder,button,a')
    )
      return;
    const pos = view.posAtCoords({ x: event.clientX, y: event.clientY });
    if (pos === null) return;
    event.preventDefault();
    event.stopPropagation();
    const anchor = event.shiftKey ? view.state.selection.main.anchor : pos;
    pointer = { anchor, x: event.clientX, y: event.clientY };
    selectPointer(anchor, pos);
    focusMarkdownInput(view);
  };
  const dragProjectedInput = (event: MouseEvent) => {
    if (!(event.buttons & 1)) {
      pointer = null;
      return;
    }
    if (!pointer || !active() || composing() || Math.hypot(event.clientX - pointer.x, event.clientY - pointer.y) < 4) return;
    const head = view.posAtCoords({ x: event.clientX, y: event.clientY }, false);
    if (head !== null) selectPointer(pointer.anchor, head);
  };
  const stopProjectedDrag = () => {
    pointer = null;
  };
  root.addEventListener('mousedown', keepProjectedInput, true);
  owner.addEventListener('mousemove', dragProjectedInput);
  owner.addEventListener('mouseup', stopProjectedDrag);
  return () => {
      root.removeEventListener('mousedown', keepProjectedInput, true);
      owner.removeEventListener('mousemove', dragProjectedInput);
      owner.removeEventListener('mouseup', stopProjectedDrag);
  };
}
