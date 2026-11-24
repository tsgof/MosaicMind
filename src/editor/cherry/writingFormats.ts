import { ensureSyntaxTree } from '@codemirror/language';
import type { EditorState } from '@codemirror/state';
import type { MarkdownFormatAction } from '../markdownFormatting';

export type WritingFormat = { id: string; label: string; action: MarkdownFormatAction };
type Basic = Extract<MarkdownFormatAction, { kind: 'basic' }>['command'];
export const writingBasic = (command: Basic, label: string): WritingFormat => ({ id: command, label, action: { kind: 'basic', command } });
export const headings: WritingFormat[] = ([1, 2, 3, 4, 5, 6] as const).map((level, i) => ({
  id: `heading-${level}`, label: `H${level} · ${'一二三四五六'[i]}级标题`, action: { kind: 'heading', level },
}));
export const lists = [writingBasic('bullet', '无序列表'), writingBasic('ordered', '有序列表'), writingBasic('task', '任务列表')];
export const bold = writingBasic('bold', '加粗'), italic = writingBasic('italic', '斜体'), newTable = writingBasic('table', '新建表格');
export const textFormats: WritingFormat[] = [
  writingBasic('strike', '删除线'), writingBasic('inlineCode', '行内代码'), writingBasic('quote', '引用'),
  { id: 'indent', label: '增加缩进', action: { kind: 'indent', outdent: false, unit: '  ' } },
  { id: 'outdent', label: '减少缩进', action: { kind: 'indent', outdent: true, unit: '  ' } },
  ...(['left', 'center', 'right', 'justify'] as const).map((align, i) => ({ id: `align-${align}`, label: ['左对齐', '居中', '右对齐', '两端对齐'][i]!, action: { kind: 'align' as const, align } })),
  ...(['underline', 'superscript', 'subscript', 'highlight'] as const).map((style, i) => ({ id: style, label: ['下划线', '上标', '下标', '高亮'][i]!, action: { kind: 'inline' as const, style } })),
  ...(['12', '14', '16', '18', '24', '32'] as const).map(size => ({ id: `size-${size}`, label: `选区字号 ${size}px`, action: { kind: 'size' as const, size } })),
];
export const insertFormats: WritingFormat[] = [
  writingBasic('fence', '代码块'), { id: 'math-inline', label: '行内公式', action: { kind: 'math', block: false } },
  { id: 'math-block', label: '独立公式', action: { kind: 'math', block: true } },
  ...(['info', 'success', 'warning', 'danger'] as const).map((tone, i) => ({ id: `panel-${tone}`, label: ['信息提示块', '成功提示块', '警告提示块', '危险提示块'][i]!, action: { kind: 'panel' as const, tone } })),
  { id: 'body-tabs', label: '正文选项卡', action: { kind: 'bodyTabs' } },
  { id: 'body-columns', label: '多列排版', action: { kind: 'bodyColumns' } },
  { id: 'body-timeline', label: '正文时间线', action: { kind: 'bodyTimeline' } },
  { id: 'toc', label: '自动目录', action: { kind: 'toc' } }, writingBasic('rule', '分隔线'),
];
type DiagramAction = Extract<MarkdownFormatAction, { kind: 'diagram' }>;
export type DiagramType = DiagramAction['diagram'];
const diagram = (type: DiagramType, label: string): WritingFormat & { action: DiagramAction } => ({
  id: `diagram-${type}`, label, action: { kind: 'diagram', diagram: type },
});
export const diagramGroups = [
  { id: 'charts', label: '插入示例图表模板', entries: [diagram('bar', '柱状图模板'), diagram('line', '折线图模板'), diagram('pie', '饼图模板')] },
  { id: 'relations', label: '流程与关系', entries: [diagram('flowchart', '流程图'), diagram('sequence', '时序图'), diagram('er', '实体关系图'), diagram('mindmap', '文内导图')] },
  { id: 'planning', label: '计划与状态', entries: [diagram('gantt', '甘特图'), diagram('state', '状态图')] },
];
export const writingFormats = [bold, italic, ...headings, ...lists, newTable, ...textFormats, ...insertFormats, ...diagramGroups.flatMap(group => group.entries)];

export function canApplyWritingFormat(state: EditorState): boolean {
  if (state.readOnly || state.selection.ranges.length !== 1) return false;
  const { from, to } = state.selection.main;
  const tree = ensureSyntaxTree(state, Math.min(state.doc.length, to + 1), 50);
  if (!tree) return false;
  let allowed = true;
  tree.iterate({ from, to: Math.min(state.doc.length, Math.max(from + 1, to)), enter(node) {
    if (['FencedCode', 'CodeBlock', 'InlineCode', 'HTMLBlock', 'HTMLTag'].includes(node.name)) { allowed = false; return false; }
  } });
  return allowed;
}

export const writingEntryCommands = [
  ['link', '插入或修改链接'], ['table', '文中表格…'], ['diagram', '文中图示…'],
  ['chart', '选择来源表格制图…'], ['resources', '图片或附件…'],
] as const;
export type WritingEntry = typeof writingEntryCommands[number][0];
