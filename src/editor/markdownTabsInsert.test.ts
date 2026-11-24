import { EditorSelection, EditorState } from '@codemirror/state';
import { describe, expect, it } from 'vitest';
import { formatMarkdown, markdownFormatActionSchema } from './markdownFormatting';
import { analyzeMarkdown } from '../services/markdownPipeline';
import { isCherryTabContainer } from '../services/cherryPanels';

function insert(source: string, anchor: number, head = anchor, readOnly = false) {
  let state = EditorState.create({ doc: source, selection: { anchor, head }, extensions: EditorState.readOnly.of(readOnly) });
  const applied = formatMarkdown({ kind: 'bodyTabs' })({ state, dispatch: tr => { state = tr.state; } });
  return { applied, source: state.doc.toString(), selected: state.sliceDoc(state.selection.main.from, state.selection.main.to) };
}

describe('insert body tabs', () => {
  it.each(['', '\ufeff', '   \n\n'])('inserts one renderable two-page group in a blank document %j', before => {
    const result = insert(before, 0);
    expect(result.applied).toBe(true);
    expect(result.selected).toBe('标签一');
    expect(result.source.startsWith(before.startsWith('\ufeff') ? '\ufeff:::tabs' : ':::tabs')).toBe(true);
    const nodes = analyzeMarkdown(result.source.replace(/^\ufeff/, ''), 'references').ast.children.filter(isCherryTabContainer);
    expect(nodes).toHaveLength(1);
    expect(nodes[0]?.children).toHaveLength(2);
  });
  it('keeps reverse-selected text and every line of its paragraph before the insertion', () => {
    const source = 'Hello **there**\ncontinued\n\n# Next';
    const result = insert(source, 10, 2);
    expect(result.applied).toBe(true);
    expect(result.source).toMatch(/^Hello \*\*there\*\*\ncontinued\n\n:::tabs[\s\S]*\n:::\n\n# Next$/);
  });
  it.each([
    ['```\ninside\n```', 'inside'], ['```\ninside\n\n', 'inside'],
    [':::tabs\n:: A\ninside\n:: B\nOther\n:::', 'inside'],
    [':::info\ninside\n:::', 'inside'], ['+++ Details\ninside\n+++', 'inside'],
    ['- inside\n  continuation', 'inside'], ['---\nname: inside\n---\n\nTitle', 'inside'],
  ])('does not write inside %j', (source, marker) => {
    expect(insert(source, source.indexOf(marker) + 1)).toMatchObject({ applied: false, source });
  });
  it('rejects cross-block selection, read-only state and multi-caret without dispatching', () => {
    const source = 'First.\n\nSecond.';
    expect(insert(source, 1, 10)).toMatchObject({ applied: false, source });
    expect(insert(source, 1, 1, true)).toMatchObject({ applied: false, source });
    const state = EditorState.create({ doc: source, extensions: EditorState.allowMultipleSelections.of(true),
      selection: EditorSelection.create([EditorSelection.cursor(1), EditorSelection.cursor(2)]) });
    expect(formatMarkdown({ kind: 'bodyTabs' })({ state, dispatch() { throw new Error('unexpected edit'); } })).toBe(false);
  });
  it('does not extend the frozen external format schema', () => {
    expect(markdownFormatActionSchema.safeParse({ kind: 'bodyTabs' }).success).toBe(false);
  });
});
