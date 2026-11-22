import { foldedRanges } from '@codemirror/language';
import { EditorView, ViewPlugin, type ViewUpdate } from '@codemirror/view';

const shortcuts = 'Control+Shift+[ Control+Shift+]';
const description = '在标题行按 Ctrl+Shift+[ 折叠章节，按 Ctrl+Shift+] 展开章节。';

/** Keep Cherry's visible gutter and shortcuts. Provide a focus-preserving
 * status and keyboard instructions on both actual input surfaces. */
export function sourceFoldAccessibility(active: () => boolean) {
  const instructions = EditorView.contentAttributes.of(view => active() && !view.dom.classList.contains('cm-native-input')
    ? { 'aria-keyshortcuts': shortcuts, 'aria-description': description } : {});
  const status = ViewPlugin.fromClass(class {
    private readonly region: HTMLElement;
    private native: HTMLTextAreaElement | null = null;
    private ready = true;
    private queued = false;
    constructor(private readonly view: EditorView) {
      this.region = view.dom.ownerDocument.createElement('div');
      this.region.className = 'cm-w06-fold-status';
      this.region.setAttribute('role', 'status');
      this.region.setAttribute('aria-live', 'polite');
      this.region.setAttribute('aria-atomic', 'true');
      view.dom.append(this.region);
      this.queueInstructions();
    }
    private queueInstructions() {
      if (this.queued) return;
      this.queued = true;
      queueMicrotask(() => {
        this.queued = false;
        if (!this.ready) return;
        const current = active() ? this.view.dom.querySelector<HTMLTextAreaElement>('.markdown-native-input') : null;
        if (this.native === current) return;
        this.clearInstructions();
        this.native = current;
        current?.setAttribute('aria-keyshortcuts', shortcuts);
        current?.setAttribute('aria-description', description);
      });
    }
    private clearInstructions() {
      this.native?.removeAttribute('aria-keyshortcuts');
      this.native?.removeAttribute('aria-description');
      this.native = null;
    }
    update({ state, startState }: ViewUpdate) {
      this.queueInstructions();
      if (!active()) { this.region.textContent = ''; return; }
      const count = foldedRanges(state).size;
      const before = foldedRanges(startState).size;
      if (count !== before) this.region.textContent = `${count > before ? '已折叠标题章节' : '已展开标题章节'}。当前折叠 ${count} 处。`;
    }
    destroy() { this.ready = false; this.clearInstructions(); this.region.remove(); }
  });
  const style = EditorView.theme({ '.cm-w06-fold-status': {
    position: 'absolute', width: '1px', height: '1px', overflow: 'hidden', clipPath: 'inset(50%)', whiteSpace: 'nowrap',
  } });
  return [instructions, status, style];
}
