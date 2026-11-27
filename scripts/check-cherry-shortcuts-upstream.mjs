import assert from 'node:assert/strict';
import { runCherryUpstream } from './cherry-upstream-browser.mjs';
import { withCherryTestBrowser } from './cherry-test-browser.mjs';

const fixture = 'alpha';
const result = await runCherryUpstream({
  feature: 'shortcuts', fixture, withBrowser: withCherryTestBrowser,
  async exercise({ page, address, screenshot, observations }) {
    page.setDefaultTimeout(5000);
    await page.setViewportSize({ width: 1200, height: 800 });
    await page.goto(address);
    const opener = page.locator('.cherry-toolbar-command');
    const panel = page.locator('.cherry-shortcut-key-config-panel-wrapper');
    const editor = page.locator('.cm-content').first();
    const source = () => page.evaluate(() => window.cherry.editor.editor.view.state.doc.toString());
    const row = hook => panel.locator(`[data-hookname="${hook}"]`);
    const chord = hook => row(hook).locator('.keyboard-key').evaluateAll(keys => keys.map(key => key.dataset.code));
    const custom = panel.locator('.shortcut-tab[data-tab="custom"]');
    const bold = row('bold');
    const begin = () => bold.locator('.shortcut-key-config-panel-kbd').dblclick();
    const format = async (key, expected) => {
      await editor.press('Control+a');
      assert.equal(await page.evaluate(() => {
        const { doc, selection } = window.cherry.editor.editor.view.state;
        return doc.sliceString(selection.main.from, selection.main.to);
      }), fixture);
      await editor.press(key);
      assert.equal(await source(), expected);
      if (expected !== fixture) {
        await editor.press('Control+z');
        assert.equal(await source(), fixture);
      }
    };
    const check = async (name, details = {}) => {
      observations.push({ name, ...details });
      await screenshot(name);
    };
    const open = async () => {
      await opener.click();
      await panel.waitFor();
    };

    await open();
    assert.equal(await custom.evaluate(el => el.classList.contains('active')), true);
    const rows = await panel.locator('[data-hookname]').evaluateAll(items => items.map(el => ({
      hook: el.dataset.hookname, keys: [...el.querySelectorAll('[data-code]')].map(key => key.dataset.code),
    })));
    const initial = await chord('bold');
    assert.ok(initial.length >= 2);
    assert.ok(rows.length > 3);
    await check('01-default', { rows });
    await panel.locator('.shortcut-tab[data-tab="static"]').click();
    const staticPanel = panel.locator('.shortcut-panel[data-panel="static"]');
    await staticPanel.waitFor();
    const staticRows = await staticPanel.locator('.shortcut-key-item').allTextContents();
    assert.ok(staticRows.length > 0);
    assert.equal(await staticPanel.locator('.edit-btn').count(), 0);
    await check('02-static', { rows: staticRows.map(text => text.replace(/\s+/g, ' ').trim()) });
    await custom.click();

    await begin();
    await page.keyboard.press('Control+Shift+Y');
    const candidate = await chord('bold');
    assert.notDeepEqual(candidate, initial);
    assert.equal(await source(), fixture);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Tab');
    assert.equal(await bold.evaluate(el => el.classList.contains('editing')), true);
    assert.deepEqual(await chord('bold'), candidate);
    await check('03-candidate', { initial, candidate });
    await bold.locator('.action-btn.cancel').click();
    assert.deepEqual(await chord('bold'), initial);
    await check('04-cancel');
    await begin();
    await page.keyboard.press('Control+Shift+Y');
    await page.keyboard.press('Enter');
    assert.deepEqual(await chord('bold'), candidate);
    await opener.click();
    await panel.waitFor({ state: 'hidden' });
    await format('Control+Shift+Y', '**alpha**');
    await format('Control+b', fixture);
    await page.reload();
    await open();
    assert.deepEqual(await chord('bold'), candidate);
    await check('05-reload');

    await panel.locator('.j-shortcut-settings-disable-btn').click();
    assert.equal(await panel.evaluate(el => el.classList.contains('disable')), true);
    assert.equal(await bold.locator('.shortcut-key-config-panel-kbd').evaluate(el => getComputedStyle(el).pointerEvents), 'none');
    await check('06-disable');
    await opener.click();
    await format('Control+Shift+Y', fixture);
    await open();
    await panel.locator('.j-shortcut-settings-disable-btn').click();
    assert.equal(await panel.evaluate(el => el.classList.contains('disable')), false);
    await panel.locator('.j-shortcut-settings-recover-btn').click();
    assert.deepEqual(await chord('bold'), initial);
    await check('07-reset');
    await opener.click();
    await format('Control+b', '**alpha**');

    await open();
    const italic = await chord('italic');
    await row('italic').hover();
    await row('italic').locator('.edit-btn').click();
    await page.keyboard.press('Control+Shift+Y');
    await page.keyboard.press('Enter');
    assert.deepEqual(await chord('italic'), candidate);
    await opener.click();
    await format('Control+Shift+Y', '*alpha*');

    await open();
    await begin();
    await page.keyboard.press('Control+Shift+Y');
    assert.deepEqual(await chord('bold'), candidate);
    await page.keyboard.press('Enter');
    assert.deepEqual(await chord('italic'), candidate);
    await check('08-duplicate-display', { keys: candidate });
    await opener.click();
    await format('Control+Shift+Y', '**alpha**');
    await format('Control+b', fixture);
    await page.reload();
    await open();
    assert.deepEqual(await chord('italic'), italic);
    assert.deepEqual(await chord('bold'), candidate);
    await check('09-duplicate-reload', { bold: candidate, italic });
    await panel.locator('.j-shortcut-settings-recover-btn').click();
    assert.deepEqual(await chord('italic'), italic);

    await page.goto(`${address}?theme=dark`);
    await open();
    await check('10-dark');
    await page.setViewportSize({ width: 520, height: 740 });
    await page.reload();
    await open();
    const bounds = await panel.boundingBox();
    assert.ok(bounds);
    await check('11-narrow', { bounds, viewport: page.viewportSize() });
  },
});
console.log(`${result.observations.length} upstream shortcut observations; evidence: ${result.out}`);
