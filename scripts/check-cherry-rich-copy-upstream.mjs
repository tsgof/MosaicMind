import assert from 'node:assert/strict';
import { richCopyFixture } from './cherry-rich-copy-fixture.mjs';
import { withCherryTestBrowser } from './cherry-test-browser.mjs';
import { runCherryUpstream } from './cherry-upstream-browser.mjs';

const { out, observations } = await runCherryUpstream({
  feature: 'rich-copy', fixture: richCopyFixture, withBrowser: withCherryTestBrowser,
  init: { toolbars: { toolbar: ['copy'], toolbarRight: [] } },
  async exercise({ page, address, observations, screenshot }) {
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(address).origin });
    for (const [mode, theme, width] of [['edit&preview', 'light', 1200], ['editOnly', 'dark', 760], ['previewOnly', 'dark', 760]]) {
      await page.setViewportSize({ width, height: 710 });
      await page.goto(`${address}?mode=${encodeURIComponent(mode)}&theme=${theme}`);
      await page.locator('.cherry').waitFor();
      const toggle = page.locator('.cherry-toolbar-button').filter({ has: page.locator('.ch-icon-copy') });
      if (!await toggle.isVisible()) {
        assert.equal(mode, 'previewOnly');
        observations.push({ mode, button: 'hidden' });
        await screenshot(`${mode}-hidden`);
        continue;
      }
      const label = await toggle.getAttribute('title') || await toggle.getAttribute('aria-label') || await toggle.getAttribute('data-tooltip');
      await screenshot(`${mode}-initial`);
      await toggle.click();
      await page.locator('.cherry-toolbar .ch-icon-ok').waitFor();
      const captured = await page.evaluate(async () => {
        const [item] = await navigator.clipboard.read();
        return { mime: item.types, plain: await (await item.getType('text/plain')).text(), html: await (await item.getType('text/html')).text() };
      });
      const plain = captured.plain.replaceAll('\r\n', '\n');
      assert.equal(plain, richCopyFixture);
      assert.match(captured.html, /<h1\b[^>]*>/u);
      assert.match(captured.html, /<table\b[^>]*>/u);
      assert.match(captured.html, /<pre\b[^>]*>/u);
      assert.match(captured.html, /https:\/\/example.test\/reference/u);
      observations.push({ mode, label, mime: captured.mime, plain, html: captured.html.slice(-6000) });
      await screenshot(`${mode}-success`);
    }
  },
});
console.log(`${observations.length} upstream rich copy observations; evidence: ${out}`);
