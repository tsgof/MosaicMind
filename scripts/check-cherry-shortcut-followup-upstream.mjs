import assert from 'node:assert/strict';
import { runCherryUpstream } from './cherry-upstream-browser.mjs';
import { withCherryTestBrowser } from './cherry-test-browser.mjs';

const fixture = 'alpha';
const commands = [
  ['link', 'Control+l'], ['image', 'Control+g'], ['find', 'Control+f'],
  ['replace', 'Control+h'], ['settings', 'Control+0'],
  ...[1, 2, 3, 4].map(level => [`size-${level}`, `Alt+${level}`]),
];
const result = await runCherryUpstream({
  feature: 'shortcut-followup', fixture, withBrowser: withCherryTestBrowser,
  async exercise({ page, address, screenshot, observations }) {
    await page.setViewportSize({ width: 1200, height: 800 });
    for (const [name, key] of commands) {
      await page.goto(address);
      const editor = page.locator('.cm-content').first();
      await editor.press('Control+a');
      const snapshot = () => page.evaluate(() => {
        const { doc, selection } = window.cherry.editor.editor.view.state;
        return { source: doc.toString(), selected: doc.sliceString(selection.main.from, selection.main.to),
          search: [...document.querySelectorAll('.cherry-searcher input')].filter(el => el.getClientRects().length).map(el => el.value),
          settings: !!document.querySelector('.cherry-shortcut-key-config-panel-wrapper')?.getClientRects().length };
      });
      assert.equal((await snapshot()).selected, fixture);
      await editor.press(key);
      const actual = await snapshot();
      if (name === 'find' || name === 'replace') {
        assert.deepEqual(actual.search, name === 'find' ? [fixture] : [fixture, '']);
        assert.equal(actual.source, fixture);
      }
      observations.push({ name, key, ...actual });
      await screenshot(name);
    }
  },
});
console.log(`${result.observations.length} upstream observations; evidence: ${result.out}`);
