import assert from 'node:assert/strict';
import { withCherryTestBrowser } from './cherry-test-browser.mjs';
import { runCherryUpstream } from './cherry-upstream-browser.mjs';

const fixture = 'alpha';
const tarball = process.argv[2];
for (const explicit of [false, true]) {
  const { out, observations } = await runCherryUpstream({
    feature: explicit ? 'toolbar-link-configured' : 'toolbar-link-default', fixture, tarball,
    withBrowser: withCherryTestBrowser,
    init: explicit ? { toolbars: { toolbar: ['bold', { insert: ['link'] }, 'settings', 'search', 'togglePreview'] } } : {},
    async exercise({ page, address, screenshot, observations }) {
      page.setDefaultTimeout(6000);
      await page.setViewportSize({ width: 1200, height: 760 });
      const body = page.locator('.cm-content').first();
      const top = page.locator('.cherry-toolbar').first();
      const read = () => page.evaluate(() => {
        const { doc, selection } = window.cherry.editor.editor.view.state;
        const toolbar = document.querySelector('.cherry-toolbar');
        return { source: doc.toString(), selection: [selection.main.from, selection.main.to],
          toolbar: toolbar?.getBoundingClientRect().height ?? 0, status: window.cherry.status.toolbar };
      });
      const record = async name => {
        const result = await read();
        observations.push({ name, ...result });
        await screenshot(name);
        return result;
      };
      const reset = async () => {
        await page.goto(address);
        await body.press('Control+a');
        assert.deepEqual((await read()).selection, [0, fixture.length]);
      };
      await reset();
      const initial = await record('shown');
      assert.ok(initial.toolbar > 0);
      await body.press('Control+Digit0');
      assert.deepEqual(await record('ctrl-zero'), initial);
      await reset();
      await body.press('Control+KeyL');
      assert.deepEqual(await record('ctrl-l'), initial);
      await reset();
      await top.locator('.cherry-toolbar-insert').click();
      await page.getByText('超链接', { exact: true }).click();
      const inserted = await record('menu-link');
      assert.equal(inserted.source, '[alpha](http://url.com) ');
      await body.press('Control+z');
      assert.equal((await read()).source, fixture);
      if (explicit) {
        await reset();
        await top.locator('.cherry-toolbar-settings').click();
        await record('settings');
        await page.getByText('隐藏工具栏', { exact: true }).click();
        await top.waitFor({ state: 'hidden' });
        const hidden = await record('menu-hide');
        assert.deepEqual(hidden, { ...initial, toolbar: 0, status: 'hide' });
        await body.press('Control+Digit0');
        assert.deepEqual(await record('ctrl-zero-after-hide'), hidden);
      } else {
        await reset();
        const opener = top.locator('.cherry-toolbar-command');
        const panel = page.locator('.cherry-shortcut-key-config-panel-wrapper');
        await opener.click();
        const row = panel.locator('[data-hookname="link"]');
        await row.locator('.shortcut-key-config-panel-kbd').dblclick();
        await page.keyboard.press('Control+Shift+KeyY');
        await page.keyboard.press('Enter');
        assert.deepEqual(await row.locator('.keyboard-key').evaluateAll(keys => keys.map(key => key.dataset.code)),
          ['Control', 'Shift', 'KeyY']);
        await record('custom-link-binding');
        await opener.click();
        await panel.waitFor({ state: 'hidden' });
        await body.press('Control+a');
        await body.press('Control+Shift+KeyY');
        assert.equal((await record('custom-link-press')).source, inserted.source);
        await body.press('Control+z');
        assert.equal((await read()).source, fixture);
      }
    },
  });
  console.log(`${observations.length} observations: ${out}`);
}
