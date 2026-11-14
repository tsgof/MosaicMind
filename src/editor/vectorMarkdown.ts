import { ViewPlugin, type EditorView, type ViewUpdate } from '@codemirror/view';
import { documentViewport, visibleDocumentLines } from '../ui/documentVectorGeometry';
import { createDocumentPaint, paintDocumentLines } from '../ui/documentVectorPaint';
import { observeVectorLayout } from '../ui/vectorLayoutObservers';
import type { ShortDocumentCache } from '../ui/shortDocumentVectorLines';
import '../ui/vectorDocument.css';

/** Measure only after CM has reconciled native input and its virtual viewport.
 * Never inspect the transient contenteditable DOM from an independent observer. */
export const vectorMarkdown = ViewPlugin.fromClass(class {
  private layer = createDocumentPaint();
  private composing = false;
  private disposed = false;
  private shortRuns: ShortDocumentCache = new WeakMap();
  private unobserve: () => void;
  constructor(private view: EditorView) {
    view.dom.append(this.layer);
    view.dom.addEventListener('compositionstart', this.start, true);
    view.dom.addEventListener('compositionend', this.end, true);
    document.addEventListener('scroll', this.measure, true);
    this.unobserve = observeVectorLayout(() => { this.shortRuns = new WeakMap(); this.measure(); });
    this.measure();
  }
  private start = () => {
    this.composing = true; this.view.dom.dataset.vectorComposing = 'true'; this.layer.style.visibility = 'hidden';
  };
  private end = () => { this.composing = false; this.measure(); };
  private measure = () => {
    if (this.disposed || this.composing) return;
    this.view.requestMeasure({ key: this,
      read: view => {
        const viewport = documentViewport(view.scrollDOM);
        return { viewport, origin: view.dom.getBoundingClientRect(), lines: visibleDocumentLines(view.scrollDOM, viewport, this.shortRuns) };
      },
      write: ({ viewport, origin, lines }) => {
        if (this.disposed || this.composing) return;
        this.layer.style.left = `${(viewport.left - origin.left) / viewport.scale}px`;
        this.layer.style.top = `${(viewport.top - origin.top) / viewport.scale}px`;
        this.layer.setAttribute('width', String(Math.max(0, viewport.right - viewport.left) / viewport.scale));
        this.layer.setAttribute('height', String(Math.max(0, viewport.bottom - viewport.top) / viewport.scale));
        paintDocumentLines(this.layer, lines);
        if (this.view.dom.dataset.vectorDocument !== 'true') this.view.dom.dataset.vectorDocument = 'true';
        if (this.view.dom.hasAttribute('data-vector-composing')) this.view.dom.removeAttribute('data-vector-composing');
        if (this.layer.style.visibility) this.layer.style.visibility = '';
      },
    });
  };
  update(update: ViewUpdate) {
    if (update.docChanged || update.viewportChanged || update.geometryChanged) this.measure();
  }
  destroy() {
    this.disposed = true; this.unobserve();
    this.view.dom.removeEventListener('compositionstart', this.start, true);
    this.view.dom.removeEventListener('compositionend', this.end, true);
    document.removeEventListener('scroll', this.measure, true);
    this.view.dom.removeAttribute('data-vector-document'); this.view.dom.removeAttribute('data-vector-composing'); this.layer.remove();
  }
});
