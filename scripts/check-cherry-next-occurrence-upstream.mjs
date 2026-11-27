import { runCherryUpstream } from './cherry-upstream-browser.mjs';
import { withCherryTestBrowser } from './cherry-test-browser.mjs';
import { checkNextOccurrence, occurrenceFixture } from './cherry-next-occurrence-cases.mjs';

const result = await runCherryUpstream({
  feature: 'next-occurrence', fixture: occurrenceFixture, withBrowser: withCherryTestBrowser,
  async exercise({ page, address, screenshot, observations }) {
    for (const [mode, query, width] of [['split', '', 1200], ['source', '?mode=editOnly&theme=dark', 520]]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(address + query);
      const editor = page.locator('.cm-content').first();
      const read = () => page.evaluate(() => {
        const { doc, selection } = window.cherry.editor.editor.view.state;
        return { source: doc.toString(), ranges: selection.ranges.map(range => [range.from, range.to]) };
      });
      await checkNextOccurrence(editor, read, async (name, actual) => {
        observations.push({ mode, name, ...actual });
        await screenshot(`${mode}-${name}`);
      });
    }
  },
});
console.log(`${result.observations.length} upstream observations; evidence: ${result.out}`);
