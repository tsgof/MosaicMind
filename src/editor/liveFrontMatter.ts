import type { EditorState, Range } from '@codemirror/state';
import { Decoration, WidgetType } from '@codemirror/view';
import { frontMatterClosing, frontMatterOpening } from '../domain/markdownFrontMatter';

export function liveFrontMatter(state: EditorState) {
  const opening = frontMatterOpening(state.sliceDoc(0, Math.min(16, state.doc.length)).split('\n', 1)[0]!);
  if (!opening) return null;
  if (!frontMatterOpening(state.doc.line(1).text)) return null;
  for (let n = 2; n <= state.doc.lines; n++) {
    const line = state.doc.line(n);
    if (line.to > 65_536) break;
    if (frontMatterClosing(line.text, opening)) return { from: 0, to: line.to, closed: true, opening };
  }
  // Unclosed/oversized candidates stay literal; never infer headings inside them.
  return { from: 0, to: state.doc.length, closed: false, opening };
}

class MetadataLabel extends WidgetType {
  constructor(readonly format: string) { super(); }
  override eq(other: MetadataLabel) { return other.format === this.format; }
  toDOM() {
    const label = document.createElement('span');
    label.className = 'markdown-metadata-label';
    label.textContent = `文档元数据 · ${this.format}`;
    return label;
  }
  override ignoreEvent() { return false; }
}

/** Line-only decoration keeps cursor navigation, native input and source history. */
export function decorateFrontMatter(state: EditorState, clip: { from: number; to: number }, active: boolean): Range<Decoration>[] {
  const matter = liveFrontMatter(state);
  if (!matter?.closed || active || clip.from > matter.to) return [];
  const result: Range<Decoration>[] = [];
  const last = state.doc.lineAt(matter.to).number;
  const first = state.doc.lineAt(clip.from).number;
  for (let n = first; n <= last && n < first + 400; n++) {
    const line = state.doc.line(n);
    if (line.from > clip.to) break;
    result.push(Decoration.line({ class: `cm-live-metadata${n === 1 ? ' cm-live-metadata-start' : n === last ? ' cm-live-metadata-end' : ''}` }).range(line.from));
    if (n === 1 || n === last) result.push(Decoration.replace(n === 1 ? { widget: new MetadataLabel(matter.opening === '---' ? 'YAML' : 'TOML') } : {}).range(line.from, line.to));
  }
  return result;
}
