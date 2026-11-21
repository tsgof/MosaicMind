import { Prec, StateField } from '@codemirror/state';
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

export function nativeMarkdownInput(wrap: () => boolean = () => true, live: () => boolean = () => false, composing: () => boolean = () => false) {
  const host = ViewPlugin.define(view => new NativeMarkdownSession(view, wrap, live));
  class NativeSlot extends WidgetType {
    override eq(other: WidgetType) { return other instanceof NativeSlot; }
    toDOM() {
      const slot = document.createElement('div'); slot.className = 'cm-native-live-slot';
      return slot;
    }
    override ignoreEvent() { return true; }
  }
  const widget = new NativeSlot();
  // Block geometry must be part of editor state, rather than a viewport
  // decoration. The real textarea supplies its measured placeholder height, including
  // long wrapped paragraphs that CM would otherwise approximate with gaps.
  const projection = StateField.define<DecorationSet>({
    create: state => { if (!live()) return Decoration.none; const range = liveInputRange(state); return Decoration.set([Decoration.replace({ block: true, widget }).range(range.from, range.to)]); },
    update: (value, transaction) => {
      if (!live()) return Decoration.none;
      if (composing() || transaction.startState.doc === transaction.state.doc && !transaction.selection && !transaction.effects.length) return value.map(transaction.changes);
      const range = liveInputRange(transaction.state);
      return Decoration.set([Decoration.replace({ block: true, widget }).range(range.from, range.to)]);
    },
    provide: field => EditorView.decorations.from(field),
  });
  return [Prec.highest(EditorView.editable.of(false)), EditorView.contentAttributes.of(() => ({ 'aria-hidden': live() ? 'false' : 'true', role: live() ? 'presentation' : 'textbox' })),
    EditorView.scrollHandler.of((view, range, options) => {
      // Explicit viewport anchors belong to CodeMirror; an active textarea
      // must not reinterpret them as a request to reveal the current caret.
      if (!live() || composing() || options.y !== 'nearest' || range.head !== view.state.selection.main.head) return false;
      const window = liveInputRange(view.state);
      if (range.head < window.from || range.head > window.to) return false;
      view.plugin(host)?.scrollToSelection(); return true;
    }),
    EditorView.editorAttributes.of(() => ({ class: live() ? 'cm-native-input cm-native-live' : 'cm-native-input' })), host, projection];
}
