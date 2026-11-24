import { decorateFrontMatter, liveFrontMatter } from './liveFrontMatter';
import { syntaxTree } from '@codemirror/language';
import { StateEffect,type EditorState,type Extension,type Range } from '@codemirror/state';
import type {WidgetType} from '@codemirror/view';
import { Decoration,EditorView,ViewPlugin,keymap,type DecorationSet,type ViewUpdate } from '@codemirror/view';
import type { SyntaxNode } from '@lezer/common';
import { parseCherryInlineColor } from '../services/cherryInlineSyntax';
import { externalMarkdownUrl,openMarkdownLink } from '../services/markdownLinks';
import { BulletWidget,ImageWidget,type LiveMarkdownContext,TaskWidget } from './markdownLiveWidgets';
export type { LiveMarkdownContext,LiveTaskTarget } from './markdownLiveWidgets';
export { toggleLiveTask } from './markdownLiveWidgets';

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
  const matter = liveFrontMatter(state);
  if (matter?.closed && position <= matter.to) return { from: matter.from, to: matter.to };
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

const styled: Record<string, string> = {
  StrongEmphasis: 'cm-live-strong', Emphasis: 'cm-live-em', Strikethrough: 'cm-live-strike', InlineCode: 'cm-live-code',
  CherrySup: 'cm-live-sup', CherrySub: 'cm-live-sub', CherryHighlight: 'cm-live-highlight', CherryUnderline: 'cm-live-underline',
};

const opaquePrefix = (state: EditorState) => liveFrontMatter(state)?.to ?? 0;

/** Bounded viewport projection, never a second document. All replacements stay
 * within a line and all widgets have fixed inline geometry. Block source lines
 * remain in CM, so selection, clipboard and empty lines keep native CM behavior. */
export function liveMarkdown(context: LiveMarkdownContext): Extension {
  return [EditorView.editorAttributes.of({ class: 'cm-live-markdown' }), ViewPlugin.fromClass(class {
    decorations: DecorationSet = Decoration.none;
    cells: DecorationSet = Decoration.none;
    private active: Span[] = [];
    private tree: ReturnType<typeof syntaxTree>;
    private timer: ReturnType<typeof setTimeout> | undefined;
    private frozen = false;
    private opaque = 0;
    diagnostics = { rebuilds: 0, nodes: 0, decorations: 0, widgets: 0, lastMs: 0, maxMs: 0 };
    constructor(readonly view: EditorView) {
      this.tree = syntaxTree(view.state); this.active = liveActiveRanges(view.state); this.opaque = opaquePrefix(view.state);
      this.rebuild(view.visibleRanges);
      view.scrollDOM.addEventListener('scroll', this.measureScrolledViewport, { passive: true });
      view.requestMeasure();
    }
    // A visible scroller can move while CM's asynchronous visibility observer
    // still describes the previous (hidden) layout. Do not leave its virtual
    // spacer on screen waiting for the observer to catch up.
    private measureScrolledViewport = () => this.view.requestMeasure();
    private rebuild(dirty: readonly Span[]) {
      const started = performance.now(), state = this.view.state, tree = syntaxTree(state);
      const ranges = merge(this.view.visibleRanges.flatMap(visible => dirty.flatMap(span => {
        const from = Math.max(visible.from, span.from), to = Math.min(visible.to, span.to);
        return from <= to ? [{ from: this.view.state.doc.lineAt(from).from, to: this.view.state.doc.lineAt(to).to }] : [];
      })));
      const additions: Range<Decoration>[] = [], lines = new Set<string>();
      const cells: Range<Decoration>[] = [];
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
        additions.push(...decorateFrontMatter(state, clip, active({ from: 0, to: this.opaque })));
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
          if ((name === 'TableHeader' || name === 'TableRow') && !active(node)) {
            lineStyle(node, `cm-live-table-row${name === 'TableHeader' ? ' cm-live-table-head' : ''}`, clip);
            // Highlighted padding can become additional flex items outside the
            // cells. Hide only the parsed row's gaps, never its source/newline.
            if (node.from >= clip.from && node.to <= clip.to && node.to <= tree.length) {
              let position = node.from;
              for (let child = node.firstChild; child; child = child.nextSibling) {
                hide(position, child.from); position = child.to;
              }
              hide(position, node.to);
            }
          }
          // An incomplete parse is not a license to infer syntax or hide source.
          if (node.to > tree.length || node.from < clip.from || node.to > clip.to) return;
          if (styled[name]) {
            mark(node.from, node.to, styled[name]!);
            if (!active(node)) for (const child of [node.firstChild, node.lastChild]) {
              if (child && /Mark$/.test(child.name)) hide(child.from, child.to);
            }
          }
          if (name === 'CherryColor' || name === 'CherrySize') {
            const header = state.sliceDoc(node.from, node.firstChild?.to ?? node.from);
            const colors = name === 'CherryColor' ? parseCherryInlineColor(state.sliceDoc(node.from, node.to)) : null;
            const style = colors ? `${colors.text ? `color:${colors.text};` : ''}${colors.background ? `background-color:${colors.background};` : ''}` :
              name === 'CherrySize' ? `font-size:${Number(header.slice(1).trim())}px` : '';
            if (style) additions.push(Decoration.mark({ attributes: { style } }).range(node.from, node.to));
            if (!active(node)) for (const child of [node.firstChild, node.lastChild]) if (child?.name === 'CherryMark') hide(child.from, child.to);
          }
          if (active(node)) return;
          if (name === 'TableCell') {
            const row = node.parent, separator = row?.parent?.getChild('TableDelimiter');
            const alignments = separator ? state.sliceDoc(separator.from, separator.to).replace(/^\s*\|/, '').replace(/\|\s*$/, '').split('|') : [];
            let column = 0;
            for (let sibling = row?.firstChild; sibling && sibling.from < node.from; sibling = sibling.nextSibling) {
              if (sibling.name === 'TableDelimiter' && sibling.from > row!.from) column++;
            }
            const alignment = alignments[column]?.trim() ?? '';
            const textAlign = alignment.endsWith(':') ? alignment.startsWith(':') ? 'center' : 'right' : 'left';
            // Cell containers must wrap every inline mark (including syntax
            // highlighting). Ordinary marks may be split at the same bounds.
            cells.push(Decoration.mark({ class: 'cm-live-table-cell', attributes: { style: `text-align: ${textAlign}` } }).range(node.from, node.to));
            // GFM unescapes pipes inside cells, including inline code. Keep the
            // original source and reveal its backslash when the table is active.
            const value = state.sliceDoc(node.from, node.to);
            for (const escape of value.matchAll(/\\\|/g)) hide(node.from + escape.index, node.from + escape.index + 1);
          }
          if (name === 'TableDelimiter') {
            if (node.parent?.name === 'Table') lineStyle(node, 'cm-live-table-separator', clip);
            else mark(node.from, node.to, 'cm-live-table-delimiter');
          }
          if (name === 'HeaderMark') hide(node.from, Math.min(state.doc.lineAt(node.to).to, node.to + (state.sliceDoc(node.to, node.to + 1) === ' ' ? 1 : 0)));
          if (name === 'QuoteMark') hide(node.from, node.to);
          if (name === 'ListMark') {
            if (/^[-+*]$/.test(state.sliceDoc(node.from, node.to))) {
              let depth = 0;
              for (let ancestor = node.parent; ancestor; ancestor = ancestor.parent) if (ancestor.name === 'BulletList') depth++;
              hide(node.from, node.to, new BulletWidget(depth > 2 ? '•' : depth > 1 ? '▪' : '◦'));
            }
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
          if (name === 'ImagePresentation') {
            const image = node.getChild('Image'), url = image?.getChild('URL');
            if (image && url) {
              const text = state.sliceDoc(image.from, image.to), label = text.slice(2, text.indexOf(']'));
              const metadata = state.sliceDoc(image.to + 1, node.to);
              hide(node.from, node.to, new ImageWidget(state.sliceDoc(url.from, url.to), `${label} · ${metadata} · 缩略图（完整效果见分栏/阅读）`, context)); return false;
            }
          }
        } });
        if (characters >= 32_768 || nodes > 3200) break;
      }
      this.decorations = this.decorations.update({
        filter: (from, to) => !ranges.some(range => intersects({ from, to }, range)), add: additions, sort: true,
      });
      this.cells = this.cells.update({
        filter: (from, to) => !ranges.some(range => intersects({ from, to }, range)), add: cells, sort: true,
      });
      this.diagnostics.rebuilds++; this.diagnostics.nodes = nodes;
      let count = 0, widgets = 0;
      this.decorations.between(0, state.doc.length, (_from, _to, value) => { count++; if (value.spec.widget) widgets++; });
      this.cells.between(0, state.doc.length, () => { count++; });
      this.diagnostics.decorations = count; this.diagnostics.widgets = widgets;
      this.diagnostics.lastMs = performance.now() - started;
      this.diagnostics.maxMs = Math.max(this.diagnostics.maxMs, this.diagnostics.lastMs);
      this.view.dom.dataset.liveDecorations = String(count); this.view.dom.dataset.liveWidgets = String(widgets);
      this.view.dom.dataset.liveUpdateMs = String(this.diagnostics.lastMs);
    }
    update(update: ViewUpdate) {
      const beforeActive = this.active, beforeOpaque = this.opaque;
      this.decorations = this.decorations.map(update.changes);
      this.cells = this.cells.map(update.changes);
      if (update.docChanged) {
        let touchesPrefix = false;
        update.changes.iterChangedRanges(from => { if (from <= Math.max(16, this.opaque)) touchesPrefix = true; });
        this.opaque = touchesPrefix ? opaquePrefix(update.state) : update.changes.mapPos(this.opaque);
      }
      if (context.composing() || update.view.compositionStarted) { this.frozen = true; this.settle(); return; }
      this.active = liveActiveRanges(update.state);
      const tree = syntaxTree(update.state);
      if (beforeOpaque !== this.opaque || this.frozen || update.viewportChanged || update.startState.readOnly !== update.state.readOnly || (!update.docChanged && tree !== this.tree)) {
        this.decorations = Decoration.none; this.cells = Decoration.none; this.rebuild(update.view.visibleRanges); this.frozen = false;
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
    destroy() {
      this.view.scrollDOM.removeEventListener('scroll', this.measureScrolledViewport);
      clearTimeout(this.timer);
    }
  }, { decorations: plugin => plugin.decorations,
    provide: plugin => EditorView.outerDecorations.of(view => view.plugin(plugin)?.cells ?? Decoration.none),
  }),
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
