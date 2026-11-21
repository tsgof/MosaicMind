import assert from 'node:assert/strict';
import { runCherryUpstream } from './cherry-upstream-browser.mjs';

import { tableSizeFixture } from './cherry-workbench-source.mjs';
const { out, observations } = await runCherryUpstream({
  feature: 'table-size',
  fixture: tableSizeFixture,
  async exercise({ page, address, observations, screenshot }) {
    const toolbar = page.locator('.cherry-toolbar'),
      insert = toolbar.locator('.cherry-toolbar-insert');
    const entry = page.locator('.cherry-dropdown-item').filter({ has: page.locator('.cherry-menu-table') });
    const grid = page.locator('.cherry-insert-table-menu:visible');
    const body = page.locator('.cm-content');
    const cell = (row, column) => grid.locator(`[data-row="${row}"][data-col="${column}"]`);
    const reset = async (url = address) => {
      await page.goto(url);
      await body.click();
      await body.press('Control+Home');
    };
    const open = async () => {
      await insert.click();
      await entry.click();
      await grid.waitFor();
    };
    const snap = async (name, shot = false) => {
      const data = await page.evaluate(() => {
        const tables = [...document.querySelectorAll('.cherry-insert-table-menu')];
        const table = tables.find((node) => node.getClientRects().length) ?? tables[0];
        const cm = window.cherry.editor.editor;
        const grid = table.getBoundingClientRect(),
          cell = table.querySelector('td');
        return {
          rows: table.querySelectorAll('tr').length,
          cells: table.querySelectorAll('td').length,
          active: [...table.querySelectorAll('.active')].map((node) => [
            Number(node.dataset.row),
            Number(node.dataset.col),
          ]),
          visible: getComputedStyle(table).display !== 'none',
          shape: [grid.x, grid.y, grid.width, grid.height],
          cellSize: [cell.getBoundingClientRect().width, cell.getBoundingClientRect().height],
          source: cm.state.doc.toString(),
          selection: cm.state.selection.main.toJSON(),
          focus: document.activeElement.className,
          keyboardTarget: cell.tabIndex,
        };
      });
      observations.push({ name, ...data });
      if (shot) await screenshot(name);
      return data;
    };
    await page.setViewportSize({ width: 1200, height: 760 });
    await reset();
    await open();
    const initial = await snap('01-grid-light', true);
    assert.equal(initial.cells, 81);
    assert.equal(initial.rows, 9);
    assert.equal(initial.active.length, 0);
    assert.equal(initial.source, tableSizeFixture);
    await cell(2, 4).hover();
    const hover = await snap('02-hover-4-by-2', true);
    assert.deepEqual(hover.active, [
      [1, 1],
      [1, 2],
      [1, 3],
      [1, 4],
      [2, 1],
      [2, 2],
      [2, 3],
      [2, 4],
    ]);
    await cell(1, 2).hover();
    assert.deepEqual((await snap('03-retreat')).active, [
      [1, 1],
      [1, 2],
    ]);
    await cell(1, 1).hover();
    await cell(1, 1).click();
    await grid.waitFor({ state: 'hidden' });
    const one = await snap('04-insert-1-by-1', true);
    assert.match(one.source, /\| Header \|\n\| ------ \|\n\| Sample \|/);
    await body.focus();
    await body.press('Control+z');
    assert.equal((await snap('05-undo')).source, tableSizeFixture);
    await open();
    await cell(3, 2).hover();
    await page.mouse.click(1190, 500);
    const outside = await snap('06-outside-cancel');
    assert.equal(outside.source, tableSizeFixture);

    await page.setViewportSize({ width: 640, height: 560 });
    await reset(address + '?mode=editOnly&theme=dark');
    const from = tableSizeFixture.indexOf('保留选中文字');
    await page.evaluate(
      ({ from }) => window.cherry.editor.editor.dispatch({ selection: { anchor: from, head: from + 6 } }),
      { from },
    );
    await open();
    await cell(9, 9).hover();
    const bigGrid = await snap('07-hover-9-by-9-dark', true);
    assert.equal(bigGrid.active.length, 81);
    assert.equal(bigGrid.source, tableSizeFixture);
    await cell(9, 9).click();
    await grid.waitFor({ state: 'hidden' });
    const big = await snap('08-insert-9-by-9', true);
    assert.equal(big.source.split(' Header |').length - 1, 9);
    assert.equal(big.source.split(' Sample |').length - 1, 81);
    assert.equal(big.source.split('保留选中文字').length - 1, 1);
    assert.ok(big.source.indexOf('保留选中文字') < big.source.indexOf('| Header |'));
  },
});
console.log(`${observations.length} upstream table-size observations; evidence: ${out}`);
