import assert from 'node:assert/strict';
import { withCherryTestBrowser } from './cherry-test-browser.mjs';
import { runCherryUpstream } from './cherry-upstream-browser.mjs';

const pixel = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jQZkAAAAASUVORK5CYII=';
const prose = 'Following text wraps alongside an image when there is enough space. '.repeat(8);
const fixture = `# Image alignment\n\n![Sample #180px](${pixel})\n\n${prose}\n`;
const result = await runCherryUpstream({ feature: 'image-float', fixture, withBrowser: withCherryTestBrowser,
  async exercise({ page, address, screenshot, observations }) {
    await page.setViewportSize({ width: 1200, height: 900 });
    page.setDefaultTimeout(8000);
    const image = page.locator('.cherry-previewer img');
    for (const [label, side] of [['左浮动', 'left'], ['右浮动', 'right']]) {
      await page.goto(address);
      await image.click();
      const option = page.locator(`.cherry-previewer-img-tool-handler [title="${label}"]`);
      await option.click();
      await page.waitForFunction(side => getComputedStyle(document.querySelector('.cherry-previewer img')).cssFloat === side, side);
      assert.ok((await page.evaluate(() => window.cherry.getValue())).includes(`#float-${side}`));
      await screenshot(side);
      observations.push({ label, side, source: 'alt marker' });
    }
  },
});
console.log(JSON.stringify({ out: result.out, observations: result.observations.length }));
