import { isolateHistory } from '@codemirror/commands';
import { EditorSelection, Transaction, type StateCommand } from '@codemirror/state';
import { analyzeMarkdown } from '../services/markdownPipeline';
import { cherryTabClasses, isCherryTabContainer } from '../services/cherryTabs';

const firstTitle = '标签一';
const template = `:::tabs\n:: ${firstTitle}\n第一页正文\n:: 标签二\n第二页正文\n:::`;

/** Insert only at a top-level boundary; never split prose or repurpose a panel. */
export const insertMarkdownTabs: StateCommand = ({ state, dispatch }) => {
  if (state.readOnly || state.selection.ranges.length !== 1 || state.doc.length > 262144) return false;
  const original = state.doc.toString();
  const bom = Number(original.startsWith('\ufeff'));
  const source = original.slice(bom);
  const { from, to } = state.selection.main;
  const low = Math.max(0, from - bom), high = Math.max(0, to - bom);
  const blocks = analyzeMarkdown(source, 'references').ast.children;
  const touched = blocks.filter(node => {
    const start = node.position?.start.offset, end = node.position?.end.offset;
    return start !== undefined && end !== undefined && start <= high && end >= low;
  });
  const block = touched[0];
  if (touched.length > 1 || (block && (!['paragraph', 'heading'].includes(block.type) ||
    low < block.position!.start.offset! || high > block.position!.end.offset!)) || (!block && low !== high)) return false;
  const offset = block?.position?.end.offset ?? high;
  const line = state.doc.lineAt(offset + bom);
  if (!block && source.slice(Math.max(0, line.from - bom), line.to - bom).trim()) return false;
  const at = block ? line.to - bom : Math.max(0, line.from - bom);
  const before = source.slice(0, at), after = source.slice(at);
  const prefix = !before || before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n';
  const suffix = !after ? '' : after.startsWith('\n\n') ? '' : after.startsWith('\n') ? '\n' : '\n\n';
  const insert = prefix + template + suffix;
  if (source.length + insert.length > 262144) return false;
  const next = analyzeMarkdown(before + insert + after, 'references').ast.children;
  if (!next.some(node => node.position?.start.offset === at + prefix.length && isCherryTabContainer(node) &&
    node.name === cherryTabClasses.group && node.children.length === 2)) return false;
  const titleFrom = bom + at + prefix.length + ':::tabs\n:: '.length;
  dispatch(state.update({
    changes: { from: bom + at, insert }, selection: EditorSelection.range(titleFrom, titleFrom + firstTitle.length),
    scrollIntoView: true, annotations: [isolateHistory.of('full'), Transaction.userEvent.of('input.format')],
  }));
  return true;
};
