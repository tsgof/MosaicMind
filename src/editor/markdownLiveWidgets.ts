import { Transaction,type EditorState } from '@codemirror/state';
import { isolateHistory } from '@codemirror/commands';
import { syntaxTree } from '@codemirror/language';
import { EditorView,WidgetType } from '@codemirror/view';
import { taskMarkerPatch } from '../domain/markdownTaskMarker';
import { resourceId } from '../domain/resourceReferences';
import { managedImageLease } from '../services/resourceResolver';
import { focusMarkdownInput } from './markdownInputFocus';

export interface LiveMarkdownContext {
  noteId: string;
  /** Session identity, readonly and host composition guards are checked at action time. */
  current(): boolean;
  composing(): boolean;
  nativeInput?(): boolean;
  notice(message: string): void;
}

export interface LiveTaskTarget { from: number; to: number; doc: EditorState['doc']; token: string }

export function toggleLiveTask(view: EditorView, target: LiveTaskTarget, context: LiveMarkdownContext): boolean {
  if (!context.current() || context.composing() || view.compositionStarted || view.state.readOnly || view.state.doc !== target.doc) return false;
  const { from, to, token } = target;
  const patch = taskMarkerPatch(from, token, token[1] === ' ');
  if (!patch || view.state.sliceDoc(from, to) !== token) return false;
  const node = syntaxTree(view.state).resolveInner(from + 1);
  if (node.name !== 'TaskMarker' || node.from !== from || node.to !== to) return false;
  view.dispatch({ changes: { from: patch.from, to: patch.to, insert: patch.insert },
    annotations: [isolateHistory.of('full'), Transaction.userEvent.of('input.task')] });
  return true;
}

export class TaskWidget extends WidgetType {
  constructor(readonly token: string, readonly context: LiveMarkdownContext, readonly readOnly: boolean) { super(); }
  override eq(other: TaskWidget) { return this.token === other.token && this.context === other.context && this.readOnly === other.readOnly; }
  toDOM(view: EditorView) {
    const button = document.createElement('button');
    button.type = 'button'; button.className = 'cm-live-task';
    button.setAttribute('role', 'checkbox'); button.setAttribute('aria-checked', String(this.token[1] !== ' '));
    button.setAttribute('aria-label', '切换任务状态'); button.title = '切换任务状态；方向键可进入源码';
    button.textContent = this.token[1] === ' ' ? '☐' : '☑';
    button.disabled = view.state.readOnly;
    // Resolve the current DOM position, then validate against the current tree.
    // A detached/retained widget must never act on a coincidentally matching task.
    const target = () => {
      if (!view.dom.contains(button)) return null;
      const from = view.posAtDOM(button);
      return { from, to: from + 3, token: this.token, doc: view.state.doc };
    };
    button.addEventListener('mousedown', event => event.preventDefault());
    button.addEventListener('click', event => {
      event.preventDefault(); const value = target(), focused = button.ownerDocument.activeElement === button;
      if (value && toggleLiveTask(view, value, this.context) && focused) focusMarkdownInput(view);
    });
    return button;
  }
  override ignoreEvent(event: Event) { return ['mousedown', 'click'].includes(event.type) || event.type === 'keydown' && ['Enter', ' '].includes((event as KeyboardEvent).key); }
}

/** Fixed, one-line thumbnail: no block widget or async height change from a
 * viewport plugin. Full size reading remains in the independent preview. */
export class ImageWidget extends WidgetType {
  private leases = new WeakMap<HTMLElement, () => void>();
  constructor(readonly reference: string, readonly label: string, readonly context: LiveMarkdownContext) { super(); }
  override eq(other: ImageWidget) { return this.reference === other.reference && this.label === other.label && this.context === other.context; }
  toDOM(view: EditorView) {
    const dom = document.createElement('span'); dom.className = 'cm-live-image';
    const edit = document.createElement('button'); edit.type = 'button'; edit.textContent = `图片：${this.label || '未命名'} · 编辑源码`;
    edit.title = this.reference; dom.append(edit);
    const enter = () => {
      if (!this.context.current() || this.context.composing() || view.compositionStarted || !view.dom.contains(dom)) return;
      const from = view.posAtDOM(dom);
      view.dispatch({ selection: { anchor: from }, effects: EditorView.scrollIntoView(from) }); focusMarkdownInput(view);
    };
    edit.addEventListener('mousedown', event => event.preventDefault()); edit.addEventListener('click', enter);
    const id = resourceId(this.reference);
    if (id && this.context.current()) {
      const img = document.createElement('img'); img.alt = this.label; img.decoding = 'async'; dom.prepend(img);
      const release = managedImageLease(this.context.noteId, id, url => {
        if (this.context.current()) { img.src = url; view.requestMeasure(); }
      }, message => { edit.title = message; edit.textContent = '图片不可用 · 编辑源码 / 重新进入以重试'; });
      img.addEventListener('error', () => { release(); img.remove(); edit.title = '图片解码失败；重新进入可重试'; });
      this.leases.set(dom, release);
    } else edit.title = `${this.reference}（未启用远程或相邻文件读取）`;
    return dom;
  }
  override destroy(dom: HTMLElement) { this.leases.get(dom)?.(); this.leases.delete(dom); }
  override ignoreEvent(event: Event) { return ['mousedown', 'click'].includes(event.type) || event.type === 'keydown' && ['Enter', ' '].includes((event as KeyboardEvent).key); }
}

export class BulletWidget extends WidgetType {
  constructor(readonly marker: string) { super(); }
  override eq(other: WidgetType) { return other instanceof BulletWidget && other.marker === this.marker; }
  toDOM() { const span = document.createElement('span'); span.className = 'cm-live-bullet'; span.textContent = this.marker; span.setAttribute('aria-hidden', 'true'); return span; }
  override ignoreEvent() { return false; }
}
