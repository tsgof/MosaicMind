import assert from 'node:assert/strict';
import { runCherryUpstream } from './cherry-upstream-browser.mjs';

const fixture = `# Complex tables

> | Group | Value |
> | --- | --- |
> | Quote | Target |

Footnote[^f]

[^f]: | Group | Value |
| --- | --- |
| Footnote | Target |

||| Group || Value ||
|| Repeat || 10 ||
|| Repeat || 20 ||
`;
const tapdSource = '||| Repeat || 10 ||\n|| Repeat || 20 ||\n|| Same || Same ||';
const { out, observations } = await runCherryUpstream({
  feature: 'complex-tables',
  fixture,
  async exercise({ page, address, observations, screenshot }) {
    await page.setViewportSize({ width: 1200, height: 760 });
    await page.goto(address);
    const input = page.locator('.cherry-previewer-table-content-handler__input textarea:visible');
    const observe = async (name) => {
      const state = await page.evaluate(() => ({
        source: window.cherry.editor.editor.state.doc.toString(),
        tables: [...document.querySelectorAll('.cherry-previewer table')].map((table) => ({
          quote: Boolean(table.closest('blockquote')),
          footnote: Boolean(table.closest('.one-footnote')),
          rows: [...table.rows].map((row) => [...row.cells].map((cell) => [cell.textContent, cell.rowSpan, cell.colSpan])),
        })),
      }));
      const observation = { name, ...state, input: (await input.count()) ? await input.inputValue() : null };
      observations.push(observation);
      await screenshot(name);
      return observation;
    };
    const defaults = await observe('01-default');
    assert.deepEqual(defaults.tables.map(({ quote, footnote }) => [quote, footnote]), [[true, false], [false, true]]);
    for (const [name, selector, rowLabel] of [
      ['quote', 'blockquote table td', 'Quote'],
      ['footnote', '.one-footnote table td', 'Footnote'],
    ]) {
      const target = page.locator(`.cherry-previewer ${selector}`).filter({ hasText: /^Target$/u });
      await target.click({ position: { x: 5, y: 5 } });
      const opened = await observe(`02-${name}-opened`);
      assert.equal(opened.input, 'Target');
      assert.equal(opened.source, fixture);
      await input.press('End');
      await input.press('x');
      const written = await observe(`03-${name}-write`);
      assert.equal(written.source, fixture.replace(`| ${rowLabel} | Target |`, `| ${rowLabel} | Targetx |`));
      await page.goto(address);
    }
    await page.evaluate((value) => {
      window.cherry.destroy();
      window.cherry = new Cherry({
        id: 'cherry', value, locale: 'zh_CN',
        editor: { defaultModel: 'edit&preview' },
        engine: { customSyntax: { tapdTable: { syntaxClass: Cherry.plugins.TapdTablePlugin, before: 'table' } } },
      });
    }, tapdSource);
    await observe('04-tapd-enabled');
    for (const span of ['rowspan', 'colspan']) {
      const merged = page.locator(`.cherry-previewer td[${span}="2"]`);
      await merged.click({ position: { x: 5, y: 5 } });
      const clicked = await observe(`05-tapd-${span}-click`);
      assert.equal(clicked.input, null);
      assert.equal(clicked.source, tapdSource);
    }
  },
});
console.log(`${observations.length} upstream complex-table observations; evidence: ${out}`);
