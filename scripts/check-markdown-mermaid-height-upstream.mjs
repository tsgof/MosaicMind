import assert from 'node:assert/strict';
import { withCherryTestBrowser } from './cherry-test-browser.mjs';
import { runCherryUpstream } from './cherry-upstream-browser.mjs';

const fixture = '# Diagram size\n\n```mermaid #300px #200px #right\nflowchart TD\n A[Start] --> B[Finish]\n```\n';
const result = await runCherryUpstream({ feature: 'mermaid-height', fixture, withBrowser: withCherryTestBrowser,
  async exercise({ page, address, screenshot, observations }) {
    await page.setViewportSize({ width: 1200, height: 850 });
    await page.goto(address);
    const graphic = page.locator('.cherry-previewer figure svg');
    await graphic.first().waitFor({ timeout: 12000 });
    const dimensions = await graphic.first().evaluate(svg => {
      const figure = svg.closest('figure');
      return [figure.style.width, figure.style.height, figure.getBoundingClientRect().height];
    });
    assert.deepEqual(dimensions, ['300px', '200px', 200]);
    assert.equal(await page.evaluate(() => window.cherry.getValue() === window.fixture), true);
    await screenshot('height-200');
    observations.push({ dimensions, source: 'Cherry uses two explicit pixel sizes in the fence info line' });
  },
});
console.log(JSON.stringify({ out: result.out, observations: result.observations }));
