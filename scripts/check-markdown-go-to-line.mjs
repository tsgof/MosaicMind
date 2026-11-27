import assert from 'node:assert/strict';
import { checkGoToLine, goToLineFixture, goToLineKey } from './cherry-go-to-line-cases.mjs';
import { readLineShortcutEditor } from './cherry-line-shortcut-cases.mjs';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';

export async function checkProductGoToLine(page, { browser, setInput, check, shot }) {
  const cm = page.locator('.markdown-source .cm-content');
  const native = page.locator('.markdown-native-input');
  const panel = page.locator('.cm-goto-line');
  const field = panel.locator('input[name="line"]');
  const read = () => readLineShortcutEditor(page);
  for (const [mode, editor] of [['standard', cm], ['compatible', native]]) {
    await setInput(mode);
    await editor.fill(goToLineFixture);
    await checkGoToLine(page, editor, read, async id => { check(`go-to-line-${mode}-${id}`, true); await shot(`go-to-line-${mode}-${id}`); });
  }
  await setInput('standard');
  await selectMarkdownDisplay(page, '分栏');
  await cm.fill('# Heading\n\ninside\n\n# Next\n');
  await page.locator('.cm-foldGutter .cm-gutterElement:not([style*="visibility"]) > [title]').first().click();
  const placeholder = page.locator('.cm-foldPlaceholder');
  await placeholder.waitFor();
  await cm.press(goToLineKey); await field.fill('3'); await field.press('Enter');
  await placeholder.waitFor({ state: 'detached' });
  assert.deepEqual(await read(), { source: '# Heading\n\ninside\n\n# Next\n', head: 11 });
  check('go-to-line reveals a folded destination without editing', true);
  await shot('go-to-line-reveal-fold');

  await cm.press(goToLineKey); await field.waitFor();
  await selectMarkdownDisplay(page, '即时编辑');
  await panel.waitFor({ state: 'detached' });
  await page.locator('.cm-live-markdown .cm-content').press(goToLineKey);
  assert.equal(await panel.count(), 0);
  check('go-to-line closes on mode switch and is inactive in live editing', true);
  await selectMarkdownDisplay(page, '源码');
  if (browser) {
    await page.setViewportSize({ width: 520, height: 760 });
    await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
    await cm.press(goToLineKey);
    await field.fill('2');
    await field.dispatchEvent('keydown', { key: 'Enter', keyCode: 13, isComposing: true, bubbles: true, cancelable: true });
    await field.waitFor();
    await shot('go-to-line-dark-narrow');
    await page.evaluate(() => {
      const view = window.editorAcceptance.view();
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: 'updated' }, selection: { anchor: 1 } });
    });
    await field.press('Enter');
    await panel.waitFor({ state: 'detached' });
    assert.deepEqual(await read(), { source: 'updated', head: 1 });
    check('go-to-line ignores composition Enter and stale source', true);
  }
}
