// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { convertMarkdownExport, markdownPrintHtml } from './markdownFormatExport';
import { analyzeMarkdown } from './markdownPipeline';
import { planTapdTableImport } from '../editor/markdownTapdImport';
import { planTableLayout } from '../editor/markdownTableLayoutPlan';

const source = '| A | B | C |\n| --- | --- | --- |\n| anchor | covered | right |\n| below | hidden | end |';
const range = { top: 1, left: 0, bottom: 2, right: 1 };
const merged = source + planTableLayout(source, 0, { kind: 'merge', range }).patches[0]!.insert;

describe('complex table export and TAPD import', () => {
  it('preserves source data by default; opt-in HTML and print use the same spans', async () => {
    const html = async (layout: boolean) => new TextDecoder().decode((await convertMarkdownExport(merged, '', 'html', layout)).data);
    expect(new TextDecoder().decode((await convertMarkdownExport(merged, '', 'md')).data)).toBe(source);
    expect(await html(false)).toContain('<td>covered</td>');
    expect(await html(false)).not.toContain('rowspan=');
    expect(await html(true)).toContain('<td rowspan="2" colspan="2">anchor</td>');
    expect(await html(true)).not.toContain('<td>covered</td>');
    expect(await markdownPrintHtml(analyzeMarkdown(merged).tree, '', false, new Map())).toContain('rowspan="2" colspan="2"');
  });
  it('writes real Word gridSpan and vMerge only for the merged export', async () => {
    const word = async (layout: boolean) => strFromU8(unzipSync((await convertMarkdownExport(merged, '', 'docx', layout)).data)['word/document.xml']!);
    expect(await word(false)).toContain('covered');
    const layout = await word(true);
    expect(layout).toContain('w:gridSpan w:val="2"');
    expect(layout).toContain('w:vMerge w:val="restart"');
    expect(layout).toContain('w:vMerge w:val="continue"');
    expect(layout).not.toContain('covered');
  });
  it('converts bounded TAPD only by explicit patch, preserving duplicate data', () => {
    const tapd = '||| Repeat || 10 ||\n|| Repeat || 20 ||\n|| Same || Same ||';
    const plan = planTapdTableImport(tapd, 0);
    expect(plan.ranges).toEqual([{ top: 1, bottom: 2, left: 0, right: 0 }, { top: 3, bottom: 3, left: 0, right: 1 }]);
    expect(plan.grid.match(/Repeat/g)).toHaveLength(2);
    expect(JSON.stringify(analyzeMarkdown(plan.patches[0]!.insert).tree)).toContain('"rowSpan":2');
    expect(() => planTapdTableImport('||| A || A ||\n|| A || B ||', 0)).toThrow('交叉合并');
    expect(() => planTapdTableImport('|| <script>bad</script> || A ||', 0)).toThrow('原始 HTML');
  });
});
