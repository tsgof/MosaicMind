import { StateEffect, Transaction, type EditorState, type Extension, type Range } from '@codemirror/state';
import { isolateHistory } from '@codemirror/commands';
import { syntaxTree } from '@codemirror/language';
import { Decoration, EditorView, ViewPlugin, WidgetType, keymap, type DecorationSet, type ViewUpdate } from '@codemirror/view';
import type { SyntaxNode } from '@lezer/common';
import { externalMarkdownUrl, openMarkdownLink } from '../services/markdownLinks';
import { resourceId } from '../domain/resourceReferences';
import { managedImageLease } from '../services/resourceResolver';
import { focusMarkdownInput } from './markdownInputFocus';

type Span = { from: number; to: number };
export const refreshLiveMarkdown = StateEffect.define<null>();
const blockNames = /^(Paragraph|ATXHeading\d|SetextHeading\d|FencedCode|CodeBlock|Table|ListItem|Blockquote|HorizontalRule|Task)$/;
const containerNames = /^(FencedCode|CodeBlock|Table|ListItem|Blockquote)$/;
const intersects = (a: Span, b: Span) => a.from <= b.to && b.from <= a.to;
const merge = (spans: Span[]) => {
  const result: Span[] = [];
  for (const span of spans.sort((a, b) => a.from - b.from)) {
    const last = result.at(-1);
    if (last && span.from <= last.to) last.to = Math.max(last.to, span.to);
    else result.push({ ...span });
  }
  return result;
};

/** All positions in this module are CM's LF-normalized UTF-16 positions. Never
 * use remark/Worker source offsets here. Resolving ancestors does not scan a tree. */
export function liveBlock(state: EditorState, position: number, outer = false): Span {
  let node: SyntaxNode | null = syntaxTree(state).resolveInner(position, -1), chosen: SyntaxNode | null = null;
  for (; node?.parent; node = node.parent) {
    if (blockNames.test(node.name) && (!chosen || outer || containerNames.test(node.name))) chosen = node;
    if (chosen && !outer && containerNames.test(node.name)) break;
  }
  const line = state.doc.lineAt(position);
  return chosen ? { from: chosen.from, to: chosen.to } : { from: line.from, to: line.to };
}
export function liveActiveRanges(state: EditorState): Span[] {
  return merge(state.selection.ranges.flatMap(range => [
    { from: range.from, to: range.to }, liveBlock(state, range.from), liveBlock(state, range.to),
  ]));
}

/** A native textarea edits a contiguous, whole-line source window. Cross-block
 * selections include everything between their endpoints, including blank lines. */
export function liveInputRange(state: EditorState): Span {
  const ranges = liveActiveRanges(state);
  return { from: state.doc.lineAt(Math.min(...ranges.map(range => range.from))).from,
    to: state.doc.lineAt(Math.max(...ranges.map(range => range.to))).to };
}

export interface LiveMarkdownContext {
  noteId: string;
  /** Session identity, readonly and host composition guards are checked at action time. */
  current(): boolean;
  composing(): boolean;
  nativeInput?(): boolean;
  notice(message: string): void;
}
export interface LiveTaskTarget extends Span { doc: EditorState['doc']; token: string }
export function toggleLiveTask(view: EditorView, target: LiveTaskTarget, context: LiveMarkdownContext): boolean {
  if (!context.current() || context.composing() || view.compositionStarted || view.state.readOnly || view.state.doc !== target.doc) return false;
  const { from, to, token } = target;
  if (!/^\[[ xX]\]$/.test(token) || view.state.sliceDoc(from, to) !== token) return false;
  const node = syntaxTree(view.state).resolveInner(from + 1);
  if (node.name !== 'TaskMarker' || node.from !== from || node.to !== to) return false;
  view.dispatch({ changes: { from: from + 1, to: from + 2, insert: token[1] === ' ' ? 'x' : ' ' },
    annotations: [isolateHistory.of('full'), Transaction.userEvent.of('input.task')] });
  return true;
}

class TaskWidget extends WidgetType {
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
class ImageWidget extends WidgetType {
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

class BulletWidget extends WidgetType {
  override eq(other: WidgetType) { return other instanceof BulletWidget; }
  toDOM() { const span = document.createElement('span'); span.className = 'cm-live-bullet'; span.textContent = '•'; span.setAttribute('aria-hidden', 'true'); return span; }
  override ignoreEvent() { return false; }
}

const styled: Record<string, string> = {
  StrongEmphasis: 'cm-live-strong', Emphasis: 'cm-live-em', Strikethrough: 'cm-live-strike', InlineCode: 'cm-live-code',
};

function opaquePrefix(state: EditorState): number {
  const opening = /^(---|\+\+\+)[ \t]*$/.exec(state.sliceDoc(0, Math.min(16, state.doc.length)).split('\n', 1)[0]!);
  if (!opening) return 0;
  // Bounded lookahead. An unclosed/very long front matter candidate stays raw;
  // interpreting it as headings/lists would hide unknown metadata syntax.
  for (let n = 2; n <= state.doc.lines; n++) {
    const line = state.doc.line(n);
    if (line.to > 65_536) return state.doc.length;
    if ((opening[1] === '---' ? /^(---|\.\.\.)[ \t]*$/ : /^\+\+\+[ \t]*$/).test(line.text)) return line.to;
  }
  return state.doc.length;
}

/** Bounded viewport projection, never a second document. All replacements stay
 * within a line and all widgets have fixed inline geometry. Block source lines
 * remain in CM, so selection, clipboard and empty lines keep native CM behavior. */
export function liveMarkdown(context: LiveMarkdownContext): Extension {
  return [EditorView.editorAttributes.of({ class: 'cm-live-markdown' }), ViewPlugin.fromClass(class {
    decorations: DecorationSet = Decoration.none;
    private active: Span[] = [];
    private tree: ReturnType<typeof syntaxTree>;
    private timer: ReturnType<typeof setTimeout> | undefined;
    private frozen = false;
    private opaque = 0;
    diagnostics = { rebuilds: 0, nodes: 0, decorations: 0, widgets: 0, lastMs: 0, maxMs: 0 };
    constructor(readonly view: EditorView) {
      this.tree = syntaxTree(view.state); this.active = liveActiveRanges(view.state); this.opaque = opaquePrefix(view.state);
      this.rebuild(view.visibleRanges);
    }
    private rebuild(dirty: readonly Span[]) {
      const started = performance.now(), state = this.view.state, tree = syntaxTree(state);
      const ranges = merge(this.view.visibleRanges.flatMap(visible => dirty.flatMap(span => {
        const from = Math.max(visible.from, span.from), to = Math.min(visible.to, span.to);
        return from <= to ? [{ from: this.view.state.doc.lineAt(from).from, to: this.view.state.doc.lineAt(to).to }] : [];
      })));
      const additions: Range<Decoration>[] = [], lines = new Set<string>();
      const nativeRange = context.nativeInput?.() ? liveInputRange(state) : null;
      let nodes = 0, characters = 0;
      const active = (span: Span) => this.active.some(range => intersects(range, span));
      const mark = (from: number, to: number, className: string) => { if (from < to) additions.push(Decoration.mark({ class: className }).range(from, to)); };
      const hide = (from: number, to: number, widget?: WidgetType) => {
        // Never replace a newline, including multiline inline-code/link syntax.
        if (from >= to || state.doc.lineAt(from).number !== state.doc.lineAt(to).number) return;
        additions.push(Decoration.replace(widget ? { widget } : {}).range(from, to));
      };
      const lineStyle = (span: Span, className: string, clip: Span, style?: string) => {
        let line = state.doc.lineAt(Math.max(span.from, clip.from));
        for (let count = 0; line.from <= Math.min(span.to, clip.to) && count < 400; count++) {
          const key = `${line.from}:${className}`;
          if (!lines.has(key)) {
            additions.push(Decoration.line({ class: className, ...(style ? { attributes: { style } } : {}) }).range(line.from));
            lines.add(key);
          }
          if (line.number === state.doc.lines) break;
          line = state.doc.line(line.number + 1);
        }
      };
      for (const range of ranges) {
        const clip = { from: range.from, to: Math.min(range.to, range.from + Math.max(0, 32_768 - characters)) };
        characters += clip.to - clip.from;
        tree.iterate({ from: clip.from, to: clip.to, enter: ref => {
          if (++nodes > 3200) return false;
          const node = ref.node, name = node.name;
          if (node.from > clip.to || node.to < clip.from) return false;
          if (node.to <= this.opaque && name !== 'Document') return false;
          if (/^(HTMLBlock|HTMLTag|LinkReference)$/.test(name)) return false;
          if (nativeRange && name !== 'Document' && node.from >= nativeRange.from && node.to <= nativeRange.to) return false;
          if (/^(ATXHeading|SetextHeading)\d$/.test(name)) lineStyle(node, `cm-live-h${name.at(-1)}`, clip);
          if (name === 'Blockquote') lineStyle(node, 'cm-live-quote', clip);
          if (name === 'FencedCode' || name === 'CodeBlock') { lineStyle(node, 'cm-live-fence', clip); }
          if (name === 'Table') lineStyle(node, 'cm-live-table', clip);
          if (name === 'TableHeader' || name === 'TableRow') {
            let columns = 0;
            const header = name === 'TableHeader' ? node : node.parent?.getChild('TableHeader');
            for (let child = header?.firstChild; child; child = child.nextSibling) if (child.name === 'TableCell') columns++;
            const grid = columns ? `grid-template-columns: repeat(${columns}, minmax(max-content, 1fr))` : undefined;
            lineStyle(node, `cm-live-table-row${name === 'TableHeader' ? ' cm-live-table-head' : ''}`, clip, grid);
          }
          // An incomplete parse is not a license to infer syntax or hide source.
          if (node.to > tree.length || node.from < clip.from || node.to > clip.to) return;
          if (styled[name]) {
            mark(node.from, node.to, styled[name]!);
            if (!active(node)) for (const child of [node.firstChild, node.lastChild]) {
              if (child && /Mark$/.test(child.name)) hide(child.from, child.to);
            }
          }
          if (active(node)) return;
          if (name === 'TableCell') mark(node.from, node.to, 'cm-live-table-cell');
          if (name === 'TableDelimiter') {
            if (node.parent?.name === 'Table') lineStyle(node, 'cm-live-table-separator', clip);
            else hide(node.from, node.to);
          }
          if (name === 'HeaderMark') hide(node.from, Math.min(state.doc.lineAt(node.to).to, node.to + (state.sliceDoc(node.to, node.to + 1) === ' ' ? 1 : 0)));
          if (name === 'QuoteMark') hide(node.from, node.to);
          if (name === 'ListMark') {
            if (/^[-+*]$/.test(state.sliceDoc(node.from, node.to))) hide(node.from, node.to, new BulletWidget());
            else mark(node.from, node.to, 'cm-live-list-marker');
          }
          if (name === 'HorizontalRule') { lineStyle(node, 'cm-live-rule', clip); hide(node.from, node.to); }
          if (name === 'CodeMark' && node.parent?.name === 'FencedCode') hide(node.from, node.to);
          if (name === 'CodeInfo') mark(node.from, node.to, 'cm-live-marker');
          if (name === 'TaskMarker') hide(node.from, node.to, new TaskWidget(state.sliceDoc(node.from, node.to), context, state.readOnly));
          if (name === 'Link' || name === 'Autolink') {
            mark(node.from, node.to, 'cm-live-link');
            if (name === 'Link') {
              const children: SyntaxNode[] = []; for (let child = node.firstChild; child; child = child.nextSibling) children.push(child);
              const url = children.find(child => child.name === 'URL');
              const closing = children.find(child => child.name === 'LinkMark' && child.from > node.from && state.sliceDoc(child.from, child.to) === ']');
              if (url && closing) { hide(node.from, node.from + 1); hide(closing.from, node.to); }
            }
          }
          if (name === 'Image') {
            const url = node.getChild('URL');
            if (url) { const text = state.sliceDoc(node.from, node.to); const end = text.indexOf(']');
              hide(node.from, node.to, new ImageWidget(state.sliceDoc(url.from, url.to), text.slice(2, end), context)); return false;
            }
          }
        } });
        if (characters >= 32_768 || nodes > 3200) break;
      }
      this.decorations = this.decorations.update({
        filter: (from, to) => !ranges.some(range => intersects({ from, to }, range)), add: additions, sort: true,
      });
      this.diagnostics.rebuilds++; this.diagnostics.nodes = nodes;
      let count = 0, widgets = 0;
      this.decorations.between(0, state.doc.length, (_from, _to, value) => { count++; if (value.spec.widget) widgets++; });
      this.diagnostics.decorations = count; this.diagnostics.widgets = widgets;
      this.diagnostics.lastMs = performance.now() - started;
      this.diagnostics.maxMs = Math.max(this.diagnostics.maxMs, this.diagnostics.lastMs);
      this.view.dom.dataset.liveDecorations = String(count); this.view.dom.dataset.liveWidgets = String(widgets);
      this.view.dom.dataset.liveUpdateMs = String(this.diagnostics.lastMs);
    }
    update(update: ViewUpdate) {
      const beforeActive = this.active;
      this.decorations = this.decorations.map(update.changes);
      if (update.docChanged) {
        let touchesPrefix = false;
        update.changes.iterChangedRanges(from => { if (from <= Math.max(16, this.opaque)) touchesPrefix = true; });
        this.opaque = touchesPrefix ? opaquePrefix(update.state) : update.changes.mapPos(this.opaque);
      }
      if (context.composing() || update.view.compositionStarted) { this.frozen = true; this.settle(); return; }
      this.active = liveActiveRanges(update.state);
      const tree = syntaxTree(update.state);
      if (this.frozen || update.viewportChanged || update.startState.readOnly !== update.state.readOnly || (!update.docChanged && tree !== this.tree)) {
        this.decorations = Decoration.none; this.rebuild(update.view.visibleRanges); this.frozen = false;
      } else {
        const dirty: Span[] = [];
        if (update.docChanged) update.changes.iterChangedRanges((from, to, fromB, toB) => {
          for (const offset of [Math.max(0, from - 1), Math.min(update.startState.doc.length, to + 1)]) {
            const span = liveBlock(update.startState, offset, true);
            dirty.push({ from: update.changes.mapPos(span.from, -1), to: update.changes.mapPos(span.to, 1) });
          }
          dirty.push(liveBlock(update.state, Math.max(0, fromB - 1), true), liveBlock(update.state, Math.min(update.state.doc.length, toB + 1), true));
        });
        if (update.selectionSet) dirty.push(...beforeActive.map(span => ({ from: update.changes.mapPos(span.from, -1), to: update.changes.mapPos(span.to, 1) })), ...this.active);
        if (dirty.length) this.rebuild(merge(dirty));
      }
      this.tree = tree;
    }
    private settle() {
      if (this.timer !== undefined) return;
      this.timer = setTimeout(() => {
        this.timer = undefined;
        if (context.composing() || this.view.compositionStarted) { this.settle(); return; }
        this.view.dispatch({ effects: refreshLiveMarkdown.of(null) });
      }, 30);
    }
    destroy() { clearTimeout(this.timer); }
  }, { decorations: plugin => plugin.decorations }),
  keymap.of([{ key: 'Mod-Enter', run: view => !context.composing() && !view.compositionStarted && openLiveLink(view, view.state.selection.main.head, context) }]),
  EditorView.domEventHandlers({
    click(event, view) {
      if (!(event.ctrlKey || event.metaKey) || context.composing() || view.compositionStarted) return false;
      const position = view.posAtCoords({ x: event.clientX, y: event.clientY });
      if (position === null) return false;
      return openLiveLink(view, position, context);
    },
    keydown(event, view) {
      if (!(event.ctrlKey || event.metaKey) || event.key !== 'Enter' || context.composing() || view.compositionStarted) return false;
      return openLiveLink(view, view.state.selection.main.head, context);
    },
  })];
}

function openLiveLink(view: EditorView, position: number, context: LiveMarkdownContext) {
  if (!context.current()) return false;
  let node: SyntaxNode | null = syntaxTree(view.state).resolveInner(position, 1);
  while (node && !['Link', 'Autolink'].includes(node.name)) node = node.parent;
  const url = node?.getChild('URL');
  if (!url) return false;
  const value = externalMarkdownUrl(view.state.sliceDoc(url.from, url.to));
  if (!value) { context.notice('此链接未启用；仅支持 HTTP/HTTPS。可直接编辑源码。'); return true; }
  void openMarkdownLink(value).catch(error => context.notice(`链接打开失败：${error instanceof Error ? error.message : String(error)}`));
  return true;
}
