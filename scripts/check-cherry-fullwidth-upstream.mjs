import assert from 'node:assert/strict';
import { runCherryUpstream } from './cherry-upstream-browser.mjs';
import { withCherryTestBrowser } from './cherry-test-browser.mjs';

const conversions = [
  ['·', '`'], ['￥', '$'], ['、', '/'], ['：', ':'], ['【', '['], ['】', ']'],
  ['（', '('], ['）', ')'], ['《', '<'], ['》', '>'], ['「', '{'], ['」', '}'], ['"', '"'],
];
const untouched = ['Ａ', '１', '！', '，', '。“”'];
const fixture = '## 合成夹具\n\n' + [...conversions.map(([before]) => before), ...untouched].map(char => `x${char}y`).join(' ') + '\n\n行内代码 `x：y`';

const result = await runCherryUpstream({
  feature: 'fullwidth', fixture, withBrowser: withCherryTestBrowser,
  async exercise({ page, address, screenshot, observations }) {
    page.setDefaultTimeout(5000);
    await page.setViewportSize({ width: 1200, height: 800 });
    const marks = page.locator('.cm-content .cm-fullWidth');
    const read = () => page.evaluate(() => {
      const { doc, selection } = window.cherry.editor.editor.view.state;
      return { source: doc.toString(), range: [selection.main.from, selection.main.to] };
    });
    for (const [label, query, width] of [['light', '', 1200], ['dark-narrow', '?theme=dark', 520]]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(address + query);
      await marks.last().waitFor();
      const visible = await marks.evaluateAll(elements => elements.map(node => ({ text: node.textContent,
        title: node.title, color: getComputedStyle(node).color, cursor: getComputedStyle(node).cursor })));
      assert.deepEqual(visible.map(mark => mark.text), [...conversions.map(([char]) => char), '：']);
      assert.ok(visible.every(mark => mark.title.includes('Ctrl/Cmd') && mark.cursor === 'pointer'));
      await marks.first().click();
      assert.equal((await read()).source, fixture);
      observations.push({ name: `${label}-marks-and-plain-click`, visible });
      await screenshot(`${label}-marks`);
    }
    await page.setViewportSize({ width: 1200, height: 800 });
    for (const [index, [before, after]] of conversions.entries()) {
      await page.goto(address);
      const target = marks.nth(index);
      await target.waitFor();
      await target.click({ modifiers: ['Control'] });
      const actual = await read();
      const from = fixture.indexOf(`x${before}y`) + 1;
      assert.equal(actual.source, fixture.slice(0, from) + after + fixture.slice(from + before.length), before);
      assert.ok(actual.range[0] >= from && actual.range[1] <= from + after.length, before);
      if (index < 4 || before === '"') await screenshot(`click-${index}`);
      if (before !== after) {
        await page.keyboard.press('Control+z');
        assert.equal((await read()).source, fixture, `undo ${before}`);
      }
      observations.push({ name: `convert-${index}`, before, after, range: actual.range, changed: before !== after });
    }
    await page.setViewportSize({ width: 520, height: 800 });
    await page.goto(address + '?theme=dark');
    const codeMark = marks.last();
    assert.equal(await codeMark.textContent(), '：');
    await codeMark.click({ modifiers: ['Control'] });
    const last = fixture.lastIndexOf('：');
    const inCode = await read();
    assert.equal(inCode.source, fixture.slice(0, last) + ':' + fixture.slice(last + 1));
    await screenshot('dark-narrow-repeat-in-inline-code');
    await page.keyboard.press('Control+z');
    assert.equal((await read()).source, fixture);
    observations.push({ name: 'dark-narrow-repeat-in-inline-code', offset: last, range: inCode.range, undo: true });
  },
});
console.log(`${result.observations.length} upstream observations; evidence: ${result.out}`);
