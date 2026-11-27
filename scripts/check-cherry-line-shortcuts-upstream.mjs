import assert from 'node:assert/strict';
import { runCherryUpstream } from './cherry-upstream-browser.mjs';
import { withCherryTestBrowser } from './cherry-test-browser.mjs';
import { checkMouseSelections } from './cherry-mouse-selection-cases.mjs';

const fixture = 'one\nalpha 中\nthree\n';
const cases = [
  ['copy', 'Control+Shift+KeyD', 'one\nalpha 中\nalpha 中\nthree\n'],
  ['move-up', 'Control+Shift+ArrowUp', 'alpha 中\none\nthree\n'],
  ['move-down', 'Control+Shift+ArrowDown', 'one\nthree\nalpha 中\n'],
];
const result = await runCherryUpstream({
  feature: 'line-shortcuts', fixture, withBrowser: withCherryTestBrowser,
  async exercise({ page, address, screenshot, observations }) {
    await page.setViewportSize({ width: 1200, height: 800 });
    await page.goto(address);
    const editor = page.locator('.cm-content').first();
    const read = () => page.evaluate(() => {
      const { doc, selection } = window.cherry.editor.editor.view.state;
      return { source: doc.toString(), head: selection.main.head };
    });
    await page.locator('.cherry-toolbar-command').click();
    await page.locator('.shortcut-tab[data-tab="static"]').click();
    const rows = (await page.locator('.shortcut-panel[data-panel="static"] .shortcut-key-item').allTextContents()).map(text => text.replace(/\s+/gu, ' ').trim());
    for (const label of ['复制并粘贴一行', '与上行互换', '与下行互换']) assert.ok(rows.some(row => row.startsWith(label)), label);
    observations.push({ name: 'builtin-rows', rows });
    await screenshot('builtin-rows');
    for (const [name, chord, expected] of cases) {
      await page.goto(address);
      await editor.press('Control+Home'); await editor.press('ArrowDown'); await editor.press('ArrowRight');
      assert.deepEqual(await read(), { source: fixture, head: 5 });
      await editor.press(chord);
      const actual = await read();
      assert.equal(actual.source, expected, name);
      await screenshot(name);
      await editor.press('Control+z');
      const undone = await read();
      assert.deepEqual(undone, { source: fixture, head: 5 });
      observations.push({ name, chord, actual, undone });
    }
    await page.goto(address);
    const selection = () => page.evaluate(() => {
      const { doc, selection } = window.cherry.editor.editor.view.state;
      return { source: doc.toString(), ranges: selection.ranges.map(range => [range.from, range.to]) };
    });
    await editor.press('Control+Home'); await editor.press('ArrowDown'); await editor.press('ArrowRight');
    const snapshots = [await selection()];
    for (let i = 1; i <= 3; ++i) {
      await editor.press('Control+KeyL');
      snapshots.push(await selection());
      await screenshot(`select-line-${i}`);
    }
    observations.push({ name: 'select-line', snapshots });
    assert.ok(snapshots.every(item => item.source === fixture));
    assert.deepEqual(snapshots.map(item => item.ranges), [[[5, 5]], [[4, 12]], [[4, 12]], [[4, 12]]]);
    await editor.press('Control+Home'); await editor.press('Shift+ArrowDown'); await editor.press('Shift+ArrowDown');
    await editor.press('Control+Shift+KeyL');
    const split = await selection();
    observations.push({ name: 'split-cursors', ...split });
    await screenshot('split-cursors');
    assert.equal(split.source, fixture);
    assert.deepEqual(split.ranges, [[3, 3], [11, 11], [17, 17]]);
    await editor.press('Control+Shift+KeyL');
    assert.deepEqual(await selection(), split, 'repeated split keeps the same distinct line ends');
    await page.keyboard.type('!');
    const typed = await selection();
    assert.equal(typed.source, 'one!\nalpha 中!\nthree!\n');
    assert.deepEqual(typed.ranges, [[4, 4], [13, 13], [20, 20]]);
    await screenshot('split-type');
    await editor.press('Control+z');
    assert.deepEqual(await selection(), split, 'one undo restores content and the three cursors');
    observations.push({ name: 'split-repeat-type-undo', typed, undone: await selection() });

    await page.goto(address + '?theme=dark');
    await page.setViewportSize({ width: 520, height: 800 });
    await editor.press('Control+End');
    await editor.press('Shift+ArrowUp');
    const reverse = await selection();
    assert.deepEqual(reverse.ranges, [[12, 18]]);
    await editor.press('Control+Shift+KeyL');
    const blank = await selection();
    assert.deepEqual(blank, { source: fixture, ranges: [[17, 17], [18, 18]] });
    await screenshot('split-reverse-includes-trailing-blank');
    observations.push({ name: 'split-reverse-includes-trailing-blank', reverse, split: blank });

    await editor.press('Control+Home');
    await editor.press('ArrowRight');
    await editor.press('Control+Shift+KeyL');
    assert.deepEqual(await selection(), { source: fixture, ranges: [[3, 3]] });
    observations.push({ name: 'split-single-caret-moves-to-line-end', ...await selection() });

    for (const [name, query, width] of [['mouse-split-light', '', 1200], ['mouse-source-dark', '?mode=editOnly&theme=dark', 520]]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(address + query);
      await checkMouseSelections(page, editor, selection, async (id, actual) => {
        observations.push({ name: id, ...actual });
        await screenshot(id);
      }, name);
    }
  },
});
console.log(`${result.observations.length} upstream observations; evidence: ${result.out}`);
