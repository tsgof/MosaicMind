import assert from 'node:assert/strict';
import { withCherryTestBrowser } from './cherry-test-browser.mjs';
import { runCherryUpstream } from './cherry-upstream-browser.mjs';

const fixture = '# Sample\n\nSome text.\n\n![Picture](sample.png)\n\n```js\nconst x = 1;\n```\n';
const result = await runCherryUpstream({ feature: 'structure-stats', fixture, withBrowser: withCherryTestBrowser,
  init: { toolbars: { toolbar: ['wordCount'], bubble: [], float: [] } },
  async exercise({ page, address, screenshot, observations }) {
    await page.setViewportSize({ width: 1200, height: 850 });
    // Use the packaged parser and menu; the relative image needs no network.
    await page.route('**/sample.png', route => route.fulfill({ contentType: 'image/png', body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jQZkAAAAASUVORK5CYII=', 'base64') }));
    await page.goto(address);
    const menu = page.locator('.cherry-toolbar [data-name="wordCount"], .cherry-toolbar .cherry-toolbar-wordCount').first();
    await menu.waitFor({ timeout: 6000 });
    const states = [];
    for (let i = 0; i < 4; i++) {
      states.push((await menu.innerText()).trim().replace(/\s+/g, ' '));
      await screenshot(`0${i}-count`);
      await menu.click();
    }
    assert.equal(new Set(states).size, 4);
    assert.match(states[1], /行/u);
    assert.match(states[2], /段.*图.*代码/u);
    assert.equal((await menu.innerText()).trim().replace(/\s+/g, ' '), states[0]);
    assert.equal(await page.evaluate(() => window.cherry.getValue() === window.fixture), true);
    observations.push({ states });
  },
});
console.log(JSON.stringify({ out: result.out, observations: result.observations }));
