import { parseCherryInlineColor } from '../services/cherryInlineSyntax';
import { inlineColorActionSchema, paintMarkdownSelection } from './markdownInlineColor';
import { cherryMarkdownSyntax } from './cherry/cherryMarkdownSyntax';
import { EditorSelection, EditorState, Transaction, type StateCommand } from '@codemirror/state';
import { insertMarkdownBodyPanel, isBodyPanelKind } from './markdownBodyPanelInsert';
import { isolateHistory } from '@codemirror/commands';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { ensureSyntaxTree, syntaxTree } from '@codemirror/language';
import { z } from 'zod';
import { formatActions, markdownCommand, markdownTab } from './markdownCommands';
import { sourceBoundary, validateSourcePatches, type SourcePatch } from '../application/markdownPatch';
import { cherryColors } from '../services/cherryInlineSyntax';
import { hexColorSchema } from './markdownBackdrop';

export const diagramSources = {
  flowchart: 'flowchart LR\n  A[开始] --> B{条件}\n  B -->|是| C[完成]\n  B -->|否| A',
  sequence: 'sequenceDiagram\n  participant A as 用户\n  participant B as 系统\n  A->>B: 请求\n  B-->>A: 响应',
  mindmap: 'mindmap\n  root((中心主题))\n    分支一\n      子主题\n    分支二',
  state: 'stateDiagram-v2\n  [*] --> 待处理\n  待处理 --> 已完成\n  已完成 --> [*]',
  er: 'erDiagram\n  USER ||--o{ DOCUMENT : owns\n  USER {\n    string name\n  }\n  DOCUMENT {\n    string title\n  }',
  gantt: 'gantt\n  title 项目计划\n  dateFormat YYYY-MM-DD\n  section 开发\n  需求 :a, 2026-11-10, 3d\n  实现 :after a, 5d',
  pie: 'pie title 数据占比\n  "类别一" : 40\n  "类别二" : 60',
  bar: 'xychart-beta\n  title "数据对比"\n  x-axis ["一月", "二月", "三月"]\n  y-axis "数值" 0 --> 100\n  bar [35, 60, 85]',
  line: 'xychart-beta\n  title "数据趋势"\n  x-axis ["一月", "二月", "三月"]\n  y-axis "数值" 0 --> 100\n  line [35, 60, 85]',
} as const;
const basicIds = formatActions.map(item => item.id);
export const markdownFormatActionSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('basic'), command: z.enum(basicIds) }),
  z.strictObject({ kind: z.literal('heading'), level: z.number().int().min(1).max(6) }),
  z.strictObject({ kind: z.literal('inline'), style: z.enum(['underline', 'superscript', 'subscript', 'highlight']) }),
  z.strictObject({ kind: z.literal('color'), color: z.enum([...cherryColors, 'default']) }),
  z.strictObject({ kind: z.literal('size'), size: z.enum(['12', '14', '16', '18', '24', '32']) }),
  z.strictObject({ kind: z.literal('align'), align: z.enum(['left', 'center', 'right', 'justify']) }),
  z.strictObject({ kind: z.literal('panel'), tone: z.enum(['info', 'success', 'warning', 'danger']) }),
  z.strictObject({ kind: z.literal('math'), block: z.boolean() }),
  z.strictObject({ kind: z.literal('diagram'), diagram: z.enum(Object.keys(diagramSources) as [keyof typeof diagramSources, ...(keyof typeof diagramSources)[]]) }),
  z.strictObject({ kind: z.literal('indent'), outdent: z.boolean(), unit: z.string().regex(/^(?: {1,8}|\t)$/).default('  ') }),
]);
// The original format tool's v1 schema stays frozen. Custom color has its own descriptor.
export const customColorActionSchema = z.strictObject({ kind: z.literal('customColor'), color: hexColorSchema });
export const tocActionSchema = z.strictObject({ kind: z.literal('toc') });
const bodyPanelActionSchema = z.strictObject({ kind: z.enum(['bodyTabs', 'bodyColumns', 'bodyTimeline']) });
const internalFormatActionSchema = z.union([markdownFormatActionSchema, customColorActionSchema, tocActionSchema, bodyPanelActionSchema]);
export type MarkdownFormatAction = z.infer<typeof internalFormatActionSchema>;

/** UI and external tools use exactly the same typed source transaction. */
export function formatMarkdown(action: MarkdownFormatAction): StateCommand {
  internalFormatActionSchema.parse(action);
  if (isBodyPanelKind(action.kind)) return insertMarkdownBodyPanel(action.kind);
  if (action.kind === 'basic') return markdownCommand(action.command);
  if (action.kind === 'heading') return markdownCommand('heading', action.level);
  if (action.kind === 'indent') return markdownTab(action.outdent, () => ({ onList: 'demote', unit: action.unit }));
  return ({ state, dispatch }) => {
    if (state.readOnly) return false;
    if (!ensureSyntaxTree(state, Math.max(...state.selection.ranges.map(range => range.to)), 100)) return false;
    if (action.kind === 'color' || action.kind === 'customColor') {
      const tree = syntaxTree(state);
      const hasBackground = state.selection.ranges.some(({ from, to }) => {
        let found = false;
        tree.iterate({ from, to, enter(node) {
          if (node.name === 'CherryColor' && parseCherryInlineColor(state.sliceDoc(node.from, node.to))?.background) found = true;
        } });
        return found;
      });
      if (hasBackground) return paintMarkdownSelection(action.color === 'default' ? { layer: 'clearText' } : { layer: 'text', color: action.color })({ state, dispatch });
    }
    const block = ['align', 'panel', 'diagram', 'toc'].includes(action.kind) || action.kind === 'math' && action.block;
    if (block && state.selection.ranges.length !== 1) return false;
    if (!block && state.selection.ranges.some(range => state.doc.lineAt(range.from).number !== state.doc.lineAt(range.to).number)) return false;
    for (const range of state.selection.ranges) {
      for (let node = syntaxTree(state).resolveInner(range.from, 1); node; node = node.parent!) {
        if (['FencedCode', 'CodeBlock', 'InlineCode', 'HTMLBlock'].includes(node.name)) return false;
      }
    }
    const spec = state.changeByRange(range => {
      let from = range.from, to = range.to;
      if (block) { from = state.doc.lineAt(from).from; to = state.doc.lineAt(to > from && state.doc.lineAt(to).from === to ? to - 1 : to).to; }
      // Drawing menus insert a valid template after selected text; they must not
      // reinterpret ordinary selected prose as Mermaid or discard that prose.
      if (action.kind === 'diagram') from = to;
      if (action.kind === 'toc') to = from;
      const selected = state.sliceDoc(from, to);
      let left = '', right = '', content = selected || '文字';
      if (action.kind === 'inline') {
        left = right = { underline: '/', superscript: '^', subscript: '^^', highlight: '==' }[action.style];
        if (action.style === 'underline') { left = ' /'; right = '/ '; }
      } else if (action.kind === 'color' || action.kind === 'customColor') { left = action.color === 'default' ? '' : `!!${action.color} `; right = action.color === 'default' ? '' : '!!'; }
      else if (action.kind === 'size') { left = `!${action.size} `; right = '!'; }
      else if (action.kind === 'align' || action.kind === 'panel') { left = `:::${action.kind === 'align' ? action.align : action.tone}\n`; right = '\n:::'; }
      else if (action.kind === 'math') { left = action.block ? '$$\n' : '$'; right = action.block ? '\n$$' : '$'; content = selected || 'E = mc^2'; }
      else if (action.kind === 'diagram') { left = '```mermaid\n'; right = '\n```'; content = selected || diagramSources[action.diagram]; }
      else if (action.kind === 'toc') { content = '[toc]'; right = '\n'; }
      const before = state.sliceDoc(Math.max(0, from - 40), from);
      const previous = action.kind === 'color' || action.kind === 'customColor' ? /!!(?:#[\da-f]{3}(?:[\da-f]{3})?|[a-z]+) $/i.exec(before)?.[0] :
        action.kind === 'size' ? /!\d{1,2} $/.exec(before)?.[0] :
        (action.kind === 'align' || action.kind === 'panel') ? /:::(?:left|center|right|justify|info|success|warning|danger)\n$/.exec(before)?.[0] :
        action.kind === 'inline' && before.endsWith(left) ? left : undefined;
      const previousRight = action.kind === 'color' || action.kind === 'customColor' ? '!!' : action.kind === 'size' ? '!' : action.kind === 'align' || action.kind === 'panel' ? '\n:::' : right;
      if (previous && state.sliceDoc(to, Math.min(state.doc.length, to + previousRight.length)) === previousRight) {
        const toggle = action.kind === 'inline';
        const opening = toggle ? '' : left, closing = toggle ? '' : right;
        const anchor = from - previous.length + opening.length;
        return { changes: [{ from: from - previous.length, to: from, insert: opening }, { from: to, to: to + previousRight.length, insert: closing }], range: EditorSelection.range(anchor, anchor + selected.length) };
      }
      if (action.kind === 'color' && action.color === 'default') return { changes: [], range };
      if (block) { if (from) left = (action.kind === 'diagram' || action.kind === 'toc' ? '\n\n' : '\n') + left; right += to < state.doc.length ? '\n' : ''; }
      const anchor = from + left.length, head = anchor + content.length;
      // Only add delimiters around existing content; preserve untouched source bytes.
      const changes = from === to ? { from, insert: left + content + right } : [{ from, insert: left }, { from: to, insert: right }];
      return { changes, range: EditorSelection.range(anchor, head) };
    });
    dispatch(state.update({ ...spec, scrollIntoView: true, annotations: [isolateHistory.of('full'), Transaction.userEvent.of('input.format')] }));
    return true;
  };
}

export const markdownFormatPlanSchema = z.strictObject({
  source: z.string().max(262144),
  selections: z.array(z.strictObject({ anchor: z.number().int().nonnegative(), head: z.number().int().nonnegative() })).min(1).max(16),
  action: markdownFormatActionSchema,
  eol: z.enum(['lf', 'crlf']),
});
export const markdownColorPlanSchema = markdownFormatPlanSchema.extend({ action: customColorActionSchema });
export const markdownInlineColorPlanSchema = markdownFormatPlanSchema.extend({ action: inlineColorActionSchema });
export const markdownTocPlanSchema = markdownFormatPlanSchema.extend({ action: tocActionSchema });
/** Pure planning in ORIGINAL UTF-16 source offsets; applying still requires the
 * existing notes_patch authorization, session/version/receipt and IME guards. */
export function planMarkdownFormat(input: z.infer<typeof markdownFormatPlanSchema>): SourcePatch[] {
  return planFormat(markdownFormatPlanSchema.parse(input));
}
export function planMarkdownColor(input: z.infer<typeof markdownColorPlanSchema>): SourcePatch[] {
  return planFormat(markdownColorPlanSchema.parse(input));
}
export function planMarkdownToc(input: z.infer<typeof markdownTocPlanSchema>): SourcePatch[] {
  return planFormat(markdownTocPlanSchema.parse(input));
}
export function planInlineColor(input: z.infer<typeof markdownInlineColorPlanSchema>): SourcePatch[] {
  return planFormat(markdownInlineColorPlanSchema.parse(input));
}
function planFormat(args: z.infer<typeof markdownInlineColorPlanSchema> | z.infer<typeof markdownFormatPlanSchema> | z.infer<typeof markdownColorPlanSchema> | z.infer<typeof markdownTocPlanSchema>): SourcePatch[] {
  const { source, selections } = args;
  const normalized = (n: number) => n - (source.slice(0, n).match(/\r\n/g)?.length ?? 0);
  if (selections.some(range => !sourceBoundary(source, range.anchor) || !sourceBoundary(source, range.head))) throw new Error('invalid_selection');
  const offsets: number[] = [];
  for (let n = 0; n <= source.length; n++) { offsets.push(n); if (source[n] === '\r' && source[n + 1] === '\n') n++; }
  const state = EditorState.create({ doc: source, selection: EditorSelection.create(selections.map(range => EditorSelection.range(normalized(range.anchor), normalized(range.head)))),
    extensions: [markdown({ base: markdownLanguage, extensions: ['inlineColor', 'color', 'customColor'].includes(args.action.kind) ? [cherryMarkdownSyntax] : [] }), EditorState.allowMultipleSelections.of(true)] });
  const patches: SourcePatch[] = [];
  const command = args.action.kind === 'inlineColor' ? paintMarkdownSelection(args.action.paint) : formatMarkdown(args.action);
  const applied = command({ state, dispatch: transaction => {
    transaction.changes.iterChanges((from, to, _a, _b, insert) => {
      const start = offsets[from]!, end = offsets[to]!;
      patches.push({ from: start, to: end, expected: source.slice(start, end), insert: insert.toString().replace(/\n/g, args.eol === 'crlf' ? '\r\n' : '\n') });
    });
  } });
  if (!applied || !patches.length) throw new Error('format_unavailable');
  validateSourcePatches(source, patches);
  return patches;
}
