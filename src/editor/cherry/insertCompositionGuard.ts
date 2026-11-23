import type { EditorState } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import { focusMarkdownInput } from '../markdownInputFocus';

const insertSelector = '[data-markdown-insert-trigger]';
const webViewPointerHandoffMs = 50;

/** WebView2 can signal compositionend before pointerdown on the insert trigger.
 * Hold publication through that handoff. Only discard the gesture's unconfirmed
 * preedit, never undo a real candidate selection or publish it as a draft. */
export function protectInsertComposition(view: EditorView, panel: HTMLElement, options: {
  windowsWebView: boolean;
  active(): boolean;
  setComposing(value: boolean): void;
  publish(): void;
  restore(state: EditorState): void;
}) {
  const events = new AbortController();
  const capture = { capture: true, signal: events.signal };
  let snapshot: EditorState | undefined, hold = false, canceled = false, ended = false, blockedPointer = false;
  let canRevertEnd = false, preedit = '', confirmationKeyAt = -Infinity;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const inEditor = (event: Event) => event.target instanceof Node && view.dom.contains(event.target);
  const fromInsert = (event: Event) => event.target instanceof Element && !!event.target.closest(insertSelector);
  const finish = () => {
    clearTimeout(timer);
    timer = undefined;
    if (!options.active()) return;
    const rollback = canceled ? snapshot : undefined;
    snapshot = undefined;
    if (rollback) options.restore(rollback);
    else if (hold) options.publish();
    hold = canceled = ended = false;
    options.setComposing(false);
  };
  panel.addEventListener('compositionstart', event => {
    if (!inEditor(event) || !options.active()) return;
    if (ended) finish();
    if (options.windowsWebView) { snapshot = view.state; hold = true; }
    confirmationKeyAt = -Infinity;
    preedit = '';
    options.setComposing(true);
  }, capture);
  panel.addEventListener('compositionupdate', event => {
    if (hold && inEditor(event)) preedit = event.data;
  }, capture);
  panel.addEventListener('keydown', event => {
    if (hold && inEditor(event) && /^(?:Space|Enter|NumpadEnter|(?:Digit|Numpad)[0-9])$/u.test(event.code)) confirmationKeyAt = performance.now();
  }, capture);
  panel.addEventListener('compositionend', event => {
    if (!inEditor(event)) return;
    clearTimeout(timer);
    // At this point the native textarea has queued its final read. A zero
    // timeout lets that read and CodeMirror's DOM observer finish first.
    ended = true;
    canRevertEnd = hold && !!preedit && event.data === preedit && performance.now() - confirmationKeyAt > 150;
    if (!canRevertEnd) canceled = false;
    timer = setTimeout(finish, canRevertEnd && !canceled ? webViewPointerHandoffMs : 0);
  }, { signal: events.signal });
  panel.addEventListener('pointerdown', event => {
    blockedPointer = event.button === 0 && hold && fromInsert(event) && (!ended || timer !== undefined);
    if (!blockedPointer) return;
    // An explicit confirmation may still be waiting for its final DOM input.
    if (ended && !canRevertEnd) { blockedPointer = false; return; }
    canceled = true;
    if (ended) { clearTimeout(timer); timer = setTimeout(finish, 0); }
    event.preventDefault();
    event.stopPropagation();
  }, capture);
  for (const type of ['mousedown', 'click'] as const) panel.addEventListener(type, event => {
    if (!blockedPointer || !fromInsert(event) || (type === 'click' && event.detail === 0)) return;
    event.preventDefault();
    event.stopPropagation();
    if (type === 'click') blockedPointer = false;
  }, capture);
  return { holding: () => hold, destroy() { events.abort(); clearTimeout(timer); } };
}

export function restoreInsertComposition(view: EditorView, state: EditorState) {
  if (view.state === state) return;
  const { scrollTop, scrollLeft } = view.scrollDOM;
  view.setState(state);
  focusMarkdownInput(view);
  view.scrollDOM.scrollTop = scrollTop;
  view.scrollDOM.scrollLeft = scrollLeft;
}
