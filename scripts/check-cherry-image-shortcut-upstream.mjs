import assert from 'node:assert/strict';
import { withCherryTestBrowser } from './cherry-test-browser.mjs';
import { runCherryUpstream } from './cherry-upstream-browser.mjs';

const fixture = 'alpha';
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aZw0AAAAASUVORK5CYII=', 'base64');
const result = await runCherryUpstream({
  feature: 'image-shortcut', fixture, withBrowser: withCherryTestBrowser,
  init: { fileUpload: '__synthetic_image_upload__' },
  async exercise({ page, address, observations, screenshot }) {
    await page.route('**/synthetic.png', route => route.fulfill({ contentType: 'image/png', body: png }));
    await page.route('**/index.html', async route => {
      const response = await route.fetch();
      const html = (await response.text()).replace('"__synthetic_image_upload__"',
        '(file, done) => done("/synthetic.png", {name: file.name})');
      await route.fulfill({ response, body: html });
    });
    await page.goto(address);
    const body = page.locator('.cm-content').first();
    const panel = page.locator('.cherry-shortcut-key-config-panel-wrapper');
    const opener = page.locator('.cherry-toolbar-command').first();
    await opener.click();
    const row = panel.locator('[data-hookname="image"]');
    await row.locator('.shortcut-key-config-panel-kbd').dblclick();
    await page.keyboard.press('Control+Shift+KeyY');
    await page.keyboard.press('Enter');
    assert.deepEqual(await row.locator('.keyboard-key').evaluateAll(keys => keys.map(key => key.dataset.code)), ['Control', 'Shift', 'KeyY']);
    await screenshot('binding');
    await opener.click();
    await panel.waitFor({ state: 'hidden' });
    await body.press('Control+a');
    const pending = page.waitForEvent('filechooser', { timeout: 2500 });
    await body.press('Control+Shift+KeyY');
    const chooser = await pending;
    const read = () => page.evaluate(() => {
      const { doc, selection } = window.cherry.editor.editor.view.state;
      return { source: doc.toString(), selection: [selection.main.from, selection.main.to] };
    });
    const before = await read();
    assert.deepEqual(before, { source: fixture, selection: [0, fixture.length] });
    observations.push({ phase: 'chooser-open', ...before });
    await screenshot('chooser-before-pick');
    await chooser.setFiles({ name: 'fixture.png', mimeType: 'image/png', buffer: png });
    await page.waitForFunction(() => window.cherry.editor.editor.view.state.doc.toString().includes('/synthetic.png'));
    const after = await read();
    observations.push({ phase: 'synthetic-pick', ...after });
    assert.match(after.source, /!\[fixture\.png\]\(\/synthetic\.png\)/u);
    await screenshot('after-pick');
  },
});
console.log(JSON.stringify(result.observations));
console.log(result.out);
