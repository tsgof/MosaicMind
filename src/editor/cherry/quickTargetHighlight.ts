import { Decoration, ViewPlugin, type EditorView, type DecorationSet, type ViewUpdate } from '@codemirror/view';
import { StateEffect } from '@codemirror/state';
import { nativeCaretGeometry } from '../nativeMarkdownNavigation';
const highlight = StateEffect.define<number | null>();
export const quickTargetHighlight = ViewPlugin.fromClass(class {
  decorations: DecorationSet = Decoration.none;
  update(update: ViewUpdate) {
    if (update.docChanged) this.decorations = Decoration.none;
    for (const transaction of update.transactions) for (const effect of transaction.effects) if (effect.is(highlight)) {
      this.decorations = effect.value === null ? Decoration.none : Decoration.set([Decoration.line({ class: 'quick-target-flash' }).range(update.state.doc.lineAt(effect.value).from)]);
    }
  }
}, { decorations: plugin => plugin.decorations });
const timers = new WeakMap<HTMLElement, ReturnType<typeof setTimeout>>();
export function highlightQuickTarget(element: HTMLElement, editor?: EditorView, position?: number) {
  clearTimeout(timers.get(element)); element.classList.add('quick-target-flash');
  if (element instanceof HTMLTextAreaElement) {
    const measure = () => {
      if (!element.isConnected || !element.classList.contains('quick-target-flash')) return;
      const { top, lineHeight } = nativeCaretGeometry(element);
      element.style.setProperty('--quick-target-top', `${top}px`);
      element.style.setProperty('--quick-target-height', `${lineHeight}px`);
    };
    measure(); requestAnimationFrame(measure);
  }
  if (editor && position !== undefined) editor.dispatch({ effects: highlight.of(position) });
  timers.set(element, setTimeout(() => {
    element.classList.remove('quick-target-flash');
    element.style.removeProperty('--quick-target-top'); element.style.removeProperty('--quick-target-height');
    if (editor?.dom.isConnected) editor.dispatch({ effects: highlight.of(null) });
    timers.delete(element);
  }, 1000));
}
