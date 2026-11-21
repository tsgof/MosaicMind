import assert from 'node:assert/strict';
import { footnoteFixture } from './cherry-footnote-fixture.mjs';
import { withCherryTestBrowser } from './cherry-test-browser.mjs';
import { runCherryUpstream } from './cherry-upstream-browser.mjs';

const { out, observations } = await runCherryUpstream({
  feature: 'footnote', fixture: footnoteFixture, withBrowser: withCherryTestBrowser,
  async exercise({ page, address, observations, screenshot }) {
    for (const [mode, width, height, theme] of [['edit&preview', 1200, 760, 'light'], ['previewOnly', 560, 620, 'dark']]) {
      const reading = mode === 'previewOnly';
      const shot = step => screenshot(`${reading ? 'reading' : 'split'}-${step}`);
      await page.setViewportSize({ width, height });
      await page.goto(`${address}?mode=${encodeURIComponent(mode)}&theme=${theme}`);
      const pane = page.locator('.cherry-previewer');
      const refs = pane.locator('a.cherry-show-bubble-card');
      const card = page.locator('.cherry-previewer-footnote-ref-hover-handler');
      const title = card.locator('.cherry-ref-bubble-card__title');
      const body = card.locator('.cherry-ref-bubble-card__content');
      await refs.first().waitFor();
      assert.equal(await refs.count(), 4);
      assert.match(await pane.innerText(), /\[\^missing\]/u);
      const first = refs.nth(0), repeat = refs.nth(1), other = refs.nth(2);
      await first.focus();
      assert.equal(await card.count(), 0, 'focus alone does not show the upstream card');
      await first.hover();
      await card.waitFor();
      assert.match(await title.innerText(), /^1\. Alpha$/u);
      assert.equal(await body.locator('strong').innerText(), '加粗');
      assert.match(await body.innerText(), /第二行脚注/u);
      assert.equal(await body.locator('a.footnote-ref').getAttribute('href'), '#fnref:1');
      assert.equal(await body.locator('a[href^="https:"]').getAttribute('href'), 'https://example.test/footnote');
      const observed = await card.evaluate(node => ({ box: node.getBoundingClientRect().toJSON(),
        style: Object.fromEntries(['minWidth', 'maxWidth', 'padding', 'borderRadius', 'backgroundColor', 'fontSize']
          .map(key => [key, getComputedStyle(node)[key]])), html: node.innerHTML }));
      observations.push({ mode, step: 'rich', ...observed });
      await shot('rich');
      await first.press('Escape');
      assert.equal(await card.isVisible(), true, 'upstream Escape does not dismiss');
      await repeat.hover();
      assert.match(await title.innerText(), /^1\. Alpha$/u);
      await other.hover();
      assert.match(await title.innerText(), /^2\. Beta$/u);
      await shot('second');
      await pane.locator('h1').hover();
      await card.waitFor({ state: 'hidden' });
      await first.click();
      assert.equal(new URL(page.url()).hash, '#fn:1');
      await pane.locator('a[id="fn:1"]').click();
      assert.equal(new URL(page.url()).hash, '#fnref:1');
      const source = await page.evaluate(() => window.cherry.getMarkdown());
      assert.equal(source.trimEnd(), footnoteFixture.trimEnd());
      observations.push({ mode, step: 'repeated, missing, mouse leave, navigation and immutable source' });
      await shot('back-reference');
    }
  },
});
console.log(`${observations.length} upstream footnote observations; evidence: ${out}`);
