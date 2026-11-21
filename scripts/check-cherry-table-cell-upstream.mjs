import assert from 'node:assert/strict';
import { runCherryUpstream } from './cherry-upstream-browser.mjs';

import { tableCellFixture as fixture } from './cherry-workbench-source.mjs';

const { out, observations } = await runCherryUpstream({
  feature: 'table-cell',
  fixture,
  async exercise({ page, address, observations, screenshot }) {
    const cards = page.locator('.cherry-previewer table');
    const cell = (row, column, which = 0) => cards.nth(which).locator('tr').nth(row).locator('th,td').nth(column);
    const active = page.locator('.cherry-previewer-table-content-handler__input textarea');
    const open = async (target) => {
      await target.click({ position: { x: 5, y: 5 } });
      await active.waitFor();
    };
    const snap = async (name, target, shot = false) => {
      const position = target ? await target.boundingBox() : null;
      const info = await page.evaluate(() => {
        const input = document.querySelector('.cherry-previewer-table-content-handler__input textarea');
        const wrapper = input?.parentElement;
        return {
          source: window.cherry.editor.editor.state.doc.toString(),
          value: input?.value,
          focus: input === document.activeElement,
          visible: !!input?.getClientRects().length,
          input: wrapper?.getBoundingClientRect().toJSON(),
          align: input && getComputedStyle(input).textAlign,
          renderedBreaks: [...document.querySelectorAll('.cherry-previewer td')]
            .filter((node) => node.querySelector('br'))
            .map((node) => node.innerHTML),
        };
      });
      observations.push({ name, target: position, ...info });
      if (shot) await screenshot(name);
      return info;
    };
    await page.setViewportSize({ width: 1200, height: 760 });
    await page.goto(address);
    await cards.nth(1).waitFor();
    await open(cell(1, 1));
    const ordinary = await snap('01-open-data-light', cell(1, 1), true);
    assert.equal(ordinary.value, '目标');
    assert.equal(ordinary.source, fixture);
    assert.equal(ordinary.focus, true);
    const box = observations.at(-1).target;
    for (const key of ['x', 'y', 'width', 'height']) assert.ok(Math.abs(box[key] - ordinary.input[key]) <= 1, key);
    await active.press('End');
    await active.press('x');
    const live = await snap('02-writes-on-keyup', cell(1, 1), true);
    assert.equal(live.source, fixture.replace('| 普通 | 目标 |', '| 普通 | 目标x |'));
    await active.press('Escape');
    const escaped = await snap('03-escape-after-write', cell(1, 1));
    assert.equal(escaped.source, live.source);
    await page.locator('.cherry-previewer h1').click();
    await active.waitFor({ state: 'detached' });
    assert.equal((await snap('04-outside-does-not-revert')).source, live.source);
    await page.locator('.cm-content').focus();
    await page.keyboard.press('Control+z');
    assert.equal((await snap('05-source-undo')).source, fixture);

    await open(cell(0, 0));
    assert.equal((await snap('06-header', cell(0, 0), true)).value, '字段');
    await page.locator('.cherry-previewer h1').click();
    await cell(2, 0).locator('strong').click();
    const nested = await snap('07-format-child-click', cell(2, 0));
    assert.equal(nested.visible, false);
    await open(cell(2, 0));
    assert.equal((await snap('08-formatted-cell-raw-source', cell(2, 0), true)).value, '**加粗**');
    await page.locator('.cherry-previewer h1').click();
    await open(cell(2, 1));
    const multiline = await snap('09-existing-br-round-trip', cell(2, 1), true);
    assert.equal(multiline.value, '上\n下');
    assert.equal(multiline.renderedBreaks.length, 2);
    await active.press('Control+End');
    await active.press('Enter');
    await active.press('z');
    const changed = await snap('10-enter-writes-br', cell(2, 1), true);
    assert.equal(changed.source, fixture.replace('上<br>下', '上<br>下<br>z'));
    await page.locator('.cherry-previewer h1').click();
    await open(cell(2, 1));
    assert.equal((await snap('11-reopened-multiline')).value, '上\n下\nz');
    await page.locator('.cherry-previewer h1').click();
    await open(cell(3, 1, 1));
    const duplicate = await snap('12-escaped-pipe-second-table', cell(3, 1, 1));
    await active.press('End');
    await active.press('x');
    const second = await snap('13-edits-only-second-duplicate');
    const secondPipe = duplicate.source.lastIndexOf('甲\\|乙');
    assert.ok(second.source.slice(0, secondPipe) === duplicate.source.slice(0, secondPipe));
    // Upstream identifies a raw pipe as the delimiter even when escaped.
    assert.equal(duplicate.value, '甲\\');
    assert.ok(second.source.slice(secondPipe).startsWith('甲\\x|乙'));
    await screenshot('13-escaped-pipe-upstream-misparse');

    await page.setViewportSize({ width: 760, height: 560 });
    await page.goto(address + '?theme=dark');
    await open(cell(1, 1));
    await snap('14-open-dark-narrow', cell(1, 1), true);
    await page.locator('.cherry-previewer').evaluate((node) => {
      node.scrollTop = 500;
    });
    await active.waitFor({ state: 'hidden' });
    assert.equal((await snap('15-scrolled-offscreen')).source, fixture);
    await page.locator('.cherry-previewer').evaluate((node) => {
      node.scrollTop = 0;
    });
    await active.waitFor();
    await snap('16-scroll-return', cell(1, 1), true);
    await page.goto(address + '?mode=previewOnly');
    await cell(1, 1).click({ position: { x: 5, y: 5 } });
    assert.equal((await snap('17-reading-does-not-open', cell(1, 1), true)).visible, false);
  },
});
console.log(`${observations.length} upstream table-cell observations; evidence: ${out}`);
