import { Prec, StateField, type EditorState } from '@codemirror/state';
import { Decoration, EditorView, ViewPlugin, WidgetType, type DecorationSet } from '@codemirror/view';
import { liveInputRange } from './markdownLive';
import { NativeMarkdownSession } from './nativeMarkdownSession';
export { nativeMarkdownElement, focusMarkdownInput } from './markdownInputFocus';

// WebView2 149 can drop alternate IME commits before sending any DOM input event
// (https://github.com/MicrosoftEdge/WebView2Feedback/issues/5625). A textarea
// avoids that native input path; CodeMirror still owns commands, source and history.
export function needsNativeMarkdownInput(mode: 'auto' | 'standard' | 'compatible', desktop: boolean, userAgent: string) {
  return mode === 'compatible' || (mode === 'auto' && desktop && /Windows/.test(userAgent) && /Edg\/149\./.test(userAgent));
}

export function nativeMarkdownInput(wrap: () => boolean = () => true, live: (state: EditorState) => boolean = () => false, composing: () => boolean = () => false, keepSingleLineGutter: boolean | (() => boolean) = false, inputRange = liveInputRange) {
  const host = ViewPlugin.define(view => new NativeMarkdownSession(view, wrap, () => live(view.state), inputRange));
  class NativeSlot extends WidgetType {
    override eq(other: WidgetType) { return other instanceof NativeSlot; }
    toDOM() {
      const slot = document.createElement('div'); slot.className = 'cm-native-live-slot';
      return slot;
    }
    override ignoreEvent() { return true; }
  }
  const widget = new NativeSlot();
  const liveReplacement = Decoration.replace({ block: true, widget });
  const nativeLine = Decoration.line({ attributes: { class: 'cm-native-live-slot cm-native-source-line', 'aria-hidden': 'true' } });
  const project = (state: EditorState) => {
    const { from, to } = inputRange(state);
    // The source view can keep the existing line and gutter. The
    // native overlay owns its input; the CM line only supplies geometry.
    return Decoration.set([(typeof keepSingleLineGutter === 'function' ? keepSingleLineGutter() : keepSingleLineGutter) && to === state.doc.lineAt(from).to
      ? nativeLine.range(from) : liveReplacement.range(from, to)]);
  };
  // Block geometry belongs to state so the measured native input can reserve
  // space even when wrapped paragraphs extend beyond the rendered viewport.
  const projection = StateField.define<DecorationSet>({
    create: state => live(state) ? project(state) : Decoration.none,
    update: (value, transaction) => {
      if (!live(transaction.state)) return Decoration.none;
      // The native bridge dispatches this annotation after committing its
      // buffered input. The parent composition flag can settle a tick later;
      // project the committed range now so its new lines are not painted twice.
      const pending = composing() && !transaction.isUserEvent('input.type.compose.start');
      if (pending || transaction.startState.doc === transaction.state.doc && !transaction.selection && !transaction.effects.length)
        return value.map(transaction.changes);
      return project(transaction.state);
    },
    provide: field => EditorView.decorations.from(field),
  });
  return [Prec.highest(EditorView.editable.of(false)), EditorView.contentAttributes.of(view => ({ 'aria-hidden': live(view.state) ? 'false' : 'true', role: live(view.state) ? 'presentation' : 'textbox' })),
    EditorView.scrollHandler.of((view, range, options) => {
      // Explicit viewport anchors belong to CodeMirror; an active textarea
      // must not reinterpret them as a request to reveal the current caret.
      if (!live(view.state) || composing() || options.y !== 'nearest' || range.head !== view.state.selection.main.head) return false;
      const window = inputRange(view.state);
      if (range.head < window.from || range.head > window.to) return false;
      view.plugin(host)?.scrollToSelection(); return true;
    }),
    EditorView.editorAttributes.of(view => ({ class: live(view.state) ? 'cm-native-input cm-native-live' : 'cm-native-input' })), host, projection];
}
