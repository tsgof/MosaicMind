import { planTableChart } from '../application/markdownTableChart';
import { tableChartSnapshots } from '../application/markdownTableChartRefresh';
import { planMarkdownTableEdits, planMarkdownTableCellInput } from './markdownTables';
import { describe, expect, it } from 'vitest';
import { planTableLayout } from './markdownTableLayoutPlan';
import { analyzeMarkdown } from '../services/markdownPipeline';
import type { SourcePatch } from '../application/markdownPatch';

const body = ['| A | B | C |', '| --- | --- | --- |', '| visible | hidden | right |', '| below | other | end |'];
const range = { top: 1, bottom: 2, left: 0, right: 1 };
function apply(source: string, patches: SourcePatch[]) {
  return patches.reduceRight((text, patch) => text.slice(0, patch.from) + patch.insert + text.slice(patch.to), source);
}

describe('reversible GFM table merge layout', () => {
  for (const prefix of ['', '> ', '    ']) {
    it(`retains all cell values and restores exact source (${JSON.stringify(prefix)})`, () => {
      const source = (prefix === '    ' ? 'Note[^f]\r\n\r\n[^f]: Note\r\n\r\n' : '') +
        body.map(line => prefix + line).join('\r\n') + '\r\n\r\nAfter.';
      const offset = source.indexOf(body[0]!);
      const plan = planTableLayout(source, offset, { kind: 'merge', range });
      expect(plan.hidden.map(cell => cell.value)).toEqual(['hidden', 'below', 'other']);
      const merged = apply(source, plan.patches);
      expect(merged).toContain(body.map(line => prefix + line).join('\r\n'));
      expect(JSON.stringify(analyzeMarkdown(merged).tree)).toContain('"rowSpan":2,"colSpan":2');
      const split = planTableLayout(merged, offset, { kind: 'split', row: 2, column: 1 });
      expect(apply(merged, split.patches)).toBe(source);
      const stale = merged.replace('visible', 'changed');
      const preview = JSON.stringify(analyzeMarkdown(stale).tree);
      expect(preview).not.toContain('"rowSpan"');
      expect(preview).toContain('"dataInvalidTableLayout":true');
      expect(preview).toContain('"value":"hidden"');
    });
  }
  it('remaps disjoint operations, updates the anchor, and guards covered values', () => {
    const source = body.join('\n');
    const merged = apply(source, planTableLayout(source, 0, { kind: 'merge', range }).patches);
    const edit = apply(merged, planMarkdownTableCellInput({ source: merged, tableFrom: 0, row: 1, column: 0 }, 'edited'));
    expect(JSON.stringify(analyzeMarkdown(edit).tree)).toContain('"rowSpan":2');
    const after = apply(edit, planMarkdownTableEdits({ source: edit, tableFrom: 0, actions: [{ kind: 'insert_column', column: 0 }] }));
    expect(JSON.stringify(analyzeMarkdown(after).tree)).toContain('"dataTableColumn":1');
    const paste = { kind: 'paste_cells', row: 1, column: 1, cells: [['replacement', 'another']] } as const;
    const actions = [{ ...paste, cells: paste.cells.map(row => [...row]) }];
    expect(() => planMarkdownTableEdits({ source: edit, tableFrom: 0, actions })).toThrow('切断合并');
    const flat = apply(edit, planMarkdownTableEdits({ source: edit, tableFrom: 0, actions, splitOverlaps: true }));
    expect(flat).toContain('| edited | replacement | another |');
    expect(flat).not.toContain('mosaicmind:table-layout');
  });
  it('keeps chart adjacency outside layout metadata and reads hidden values', () => {
    const source = '| Name | Value |\n| --- | --- |\n| One | 10 |\n| Two | 20 |';
    const merged = apply(source, planTableLayout(source, 0, { kind: 'merge', range: { top: 1, bottom: 2, left: 0, right: 0 } }).patches);
    const options = { kind: 'bar', category: 0, value: 1 } as const;
    const snapshot = planTableChart({ source: merged, tableFrom: 0, options });
    expect(snapshot.preview.points).toEqual([{ label: 'One', value: 10 }, { label: 'Two', value: 20 }]);
    const text = apply(merged, [snapshot.patch]);
    expect(tableChartSnapshots(text, 0)).toHaveLength(1);
    expect(JSON.stringify(analyzeMarkdown(text).tree)).toContain('"rowSpan":2');
    const linked = planTableChart({ source: merged, tableFrom: 0, options }, 'linked');
    expect(JSON.stringify(analyzeMarkdown(apply(merged, [linked.patch])).tree)).toContain('"dataLinkedTableChart":true');
  });
  it('rebinds only the adjacent marker and previews current kept and hidden cells', () => {
    for (const prefix of ['', '> ', '    ']) {
      const intro = prefix === '    ' ? 'Note[^f]\r\n\r\n[^f]: Note\r\n\r\n' : '';
      const source = intro + body.map(line => prefix + line).join('\r\n') + '\r\n\r\nAfter.';
      const offset = source.indexOf(body[0]!);
      const merged = apply(source, planTableLayout(source, offset, { kind: 'merge', range }).patches);
      const stale = merged.replace('visible | hidden', 'current | new hidden');
      const plan = planTableLayout(stale, offset, { kind: 'rebind' });
      expect(plan.rebind).toEqual([{ range, anchor: 'current' }]);
      expect(plan.hidden.map(cell => cell.value)).toEqual(['new hidden', 'below', 'other']);
      expect(plan.patches).toHaveLength(1);
      expect(plan.patches[0]!.expected).toMatch(/^<!-- mosaicmind:table-layout /u);
      const rebound = apply(stale, plan.patches);
      expect(JSON.stringify(analyzeMarkdown(rebound).tree)).toContain('"rowSpan":2');
      expect(apply(rebound, planTableLayout(rebound, offset, { kind: 'split', row: 1, column: 0 }).patches))
        .toBe(source.replace('visible | hidden', 'current | new hidden'));
    }
  });
  it('refuses rebind after an out-of-bounds deletion, corrupt marker or missing adjacency', () => {
    const source = body.join('\n');
    const merged = apply(source, planTableLayout(source, 0, { kind: 'merge', range }).patches);
    expect(() => planTableLayout(merged.replace('\n| below | other | end |', ''), 0, { kind: 'rebind' })).toThrow('越界');
    expect(() => planTableLayout(merged.replace('"version":1', '"version":2'), 0, { kind: 'rebind' })).toThrow('无法识别');
    expect(() => planTableLayout(merged.replace('\n<!--', '\n\n<!--'), 0, { kind: 'rebind' })).toThrow('没有需要');
    expect(() => planTableLayout(merged, 0, { kind: 'rebind' })).toThrow('没有需要');
  });
  it('rejects overlaps and a selection that spans header and body', () => {
    const source = body.join('\n');
    const merged = apply(source, planTableLayout(source, 0, { kind: 'merge', range }).patches);
    expect(() => planTableLayout(merged, 0, { kind: 'merge', range })).toThrow();
    expect(() => planTableLayout(source, 0, { kind: 'merge', range: { ...range, top: 0 } })).toThrow();
  });
});
