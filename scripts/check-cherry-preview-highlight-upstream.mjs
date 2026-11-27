import assert from 'node:assert/strict';
import { runCherryUpstream } from './cherry-upstream-browser.mjs';
import { withCherryTestBrowser } from './cherry-test-browser.mjs';

const result = await runCherryUpstream({
  feature: 'preview-highlight', fixture: '# First\n\nSecond paragraph\n\nThird paragraph', withBrowser: withCherryTestBrowser,
  async exercise({ page, address, screenshot, observations }) {
    for (const [theme, width] of [['light', 1200], ['dark', 740]]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(`${address}?theme=${theme}`);
      const editor = page.locator('.cm-content').first();
      const marked = page.locator('.cherry-highlight-line');
      await editor.press('Control+End');
      await marked.getByText('Third paragraph', { exact: true }).or(marked.filter({ hasText: 'Third paragraph' })).first().waitFor();
      assert.deepEqual(await marked.allTextContents(), ['Third paragraph']);
      await screenshot(`${theme}-third`);
      await editor.press('Control+Home');
      assert.deepEqual(await marked.allTextContents(), ['First']);
      await screenshot(`${theme}-first`);
      observations.push({ theme, targets: ['Third paragraph', 'First'] });
    }
  },
});
console.log(`${result.observations.length} upstream scenarios; evidence: ${result.out}`);
