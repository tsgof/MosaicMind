import assert from 'node:assert/strict';
import { withCherryTestBrowser } from './cherry-test-browser.mjs';
import { runCherryUpstream } from './cherry-upstream-browser.mjs';

const fixture = 'alpha';
const result = await runCherryUpstream({
  feature: 'toolbar-shortcut', fixture, withBrowser: withCherryTestBrowser,
  async exercise({ page, address, observations, screenshot }) {
    await page.goto(address);
    const body = page.locator('.cm-content').first();
    const panel = page.locator('.cherry-shortcut-key-config-panel-wrapper');
    const opener = page.locator('.cherry-toolbar-command').first();
    await opener.click();
    const row = panel.locator('[data-hookname="shortcutKeySetting"]');
    await row.locator('.shortcut-key-config-panel-kbd').dblclick();
    await page.keyboard.press('Control+Shift+KeyY');
    await page.keyboard.press('Enter');
    assert.deepEqual(await row.locator('.keyboard-key').evaluateAll(keys => keys.map(key => key.dataset.code)), ['Control', 'Shift', 'KeyY']);
    await screenshot('candidate-saved');
    await opener.click();
    await panel.waitFor({ state: 'hidden' });
    await body.press('Control+a');
    for (const phase of ['first', 'second']) {
      await body.press('Control+Shift+KeyY');
      const state = await page.evaluate(() => {
        const { doc, selection } = window.cherry.editor.editor.view.state;
        return { source: doc.toString(), selection: [selection.main.from, selection.main.to],
          toolbar: document.querySelector('.cherry-toolbar').getBoundingClientRect().height,
          panel: !!document.querySelector('.cherry-shortcut-key-config-panel-wrapper')?.getBoundingClientRect().height };
      });
      assert.equal(state.source, fixture);
      assert.deepEqual(state.selection, [0, fixture.length]);
      observations.push({ phase, ...state });
      await screenshot(phase);
    }
  },
});
console.log(JSON.stringify(result.observations));
console.log(result.out);
