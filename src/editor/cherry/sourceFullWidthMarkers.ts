import { Facet, type Range } from '@codemirror/state';
import { Decoration, ViewPlugin, type EditorView, type ViewUpdate } from '@codemirror/view';
import { halfWidthFor } from '../../application/markdownHalfWidth';
import './sourceFullWidthMarkers.css';

export const showSourceFullWidthMarkers = Facet.define<boolean, boolean>({ combine: values => values.includes(true) });
const title = '按住Ctrl/Cmd点击切换成半角（Hold down Ctrl/Cmd and click to switch to half-width）';

export function sourceFullWidthMarkers(sourceMode: () => boolean, convert: (view: EditorView, from: number) => boolean) {
  const enabled = (view: EditorView) => sourceMode() && view.state.facet(showSourceFullWidthMarkers) && !view.state.readOnly;
  function marks(view: EditorView) {
    const ranges: Range<Decoration>[] = [];
    for (const { from, to } of view.visibleRanges) {
      const text = view.state.sliceDoc(from, to);
      for (let index = 0; index < text.length; index++) {
        if (!halfWidthFor(text.charAt(index))) continue;
        const at = from + index;
        // Distinct attributes keep adjacent equal glyphs in separate DOM spans.
        ranges.push(Decoration.mark({ class: 'cm-fullWidth', attributes: { title, 'data-fullwidth-mark': String(at) } }).range(at, at + 1));
      }
    }
    return Decoration.set(ranges, true);
  }
  return ViewPlugin.fromClass(class {
    active;
    refresh = false;
    decorations;
    constructor(view: EditorView) {
      this.active = enabled(view);
      this.decorations = this.active ? marks(view) : Decoration.none;
    }
    update(update: ViewUpdate) {
      const active = enabled(update.view);
      if (!active) this.decorations = Decoration.none;
      else if (update.view.compositionStarted) {
        this.decorations = this.decorations.map(update.changes);
        this.refresh = true;
      } else if (this.refresh || !this.active || update.docChanged || update.viewportChanged) {
        this.decorations = marks(update.view);
        this.refresh = false;
      }
      this.active = active;
    }
  }, {
    decorations: value => value.decorations,
    eventHandlers: {
      mousedown(event, view) {
        if (event.defaultPrevented || event.button !== 0 || event.buttons !== 1 || !(event.ctrlKey || event.metaKey) ||
          event.shiftKey || event.altKey || !enabled(view) || !(event.target instanceof Element)) return false;
        const mark = event.target.closest<HTMLElement>('[data-fullwidth-mark]');
        if (!mark || !view.contentDOM.contains(mark) || !halfWidthFor(mark.textContent ?? '')) return false;
        const at = view.posAtDOM(mark);
        if (view.state.sliceDoc(at, at + 1) !== mark.textContent) return false;
        return convert(view, at);
      },
    },
  });
}
