import { runCherryUpstream } from './cherry-upstream-browser.mjs';
import { withCherryTestBrowser } from './cherry-test-browser.mjs';
import { checkGoToLine, goToLineFixture } from './cherry-go-to-line-cases.mjs';

const result = await runCherryUpstream({
  feature: 'go-to-line', fixture: goToLineFixture, withBrowser: withCherryTestBrowser,
  async exercise({ page, address, screenshot, observations }) {
    for (const [mode, width, query] of [['split', 1200, ''], ['source', 520, '?mode=editOnly&theme=dark']]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(address + query);
      await checkGoToLine(page, page.locator('.cm-content').first(), () => page.evaluate(() => {
        const { doc, selection } = window.cherry.editor.editor.view.state;
        return { source: doc.toString(), head: selection.main.head };
      }), async name => { await screenshot(`${mode}-${name}`); observations.push({ mode, name }); });
    }
  },
});
console.log(`${result.observations.length} upstream observations; evidence: ${result.out}`);
