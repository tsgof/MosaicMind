import assert from 'node:assert/strict';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';
import { checkWordShortcuts, readWordState, wordCases, wordFixture } from './cherry-word-shortcut-cases.mjs';

export async function checkWordBrowser({ page, chooseInput, check, help, close, screenshot, skipHelp = false }) {
  const read = () => readWordState(page);
  await selectMarkdownDisplay(page, '源码');
  const standard = page.locator('.markdown-source .cm-content');
  if (!skipHelp) await check('word-shortcut-help', async () => {
    await page.setViewportSize({ width: 520, height: 740 });
    await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' });
    await help.click();
    await page.getByRole('tab', { name: '自定义快捷键' }).press('ArrowRight');
    const builtin = page.getByRole('tabpanel', { name: '内置快捷键' });
    for (const { label, cap } of wordCases) {
      const row = builtin.getByRole('listitem').filter({ hasText: label });
      assert.equal(await row.locator('kbd').textContent(), cap);
    }
    await builtin.getByText(wordCases[2].label, { exact: true }).scrollIntoViewIfNeeded();
    await screenshot('word-builtin-narrow');
    await close();
    assert.equal(await help.evaluate(node => node === document.activeElement), true);
    await page.setViewportSize({ width: 1200, height: 800 });
    await page.emulateMedia({ forcedColors: 'none', reducedMotion: 'no-preference' });
  });
  await standard.fill(wordFixture);
  await check('word-shortcuts-standard', () => checkWordShortcuts(standard, read, screenshot, 'standard', { composition: true }));
  await chooseInput('compatible'); await selectMarkdownDisplay(page, '分栏');
  const compatible = page.locator('.markdown-native-input');
  await check('word-shortcuts-compatible', () => checkWordShortcuts(compatible, read, screenshot, 'compatible', { composition: true }));
  await check('word-shortcuts-frozen', async () => {
    await page.evaluate(() => window.editorAcceptance.renderEditor(true, true));
    assert.equal(await compatible.evaluate(node => node.readOnly), true);
    await checkWordShortcuts(compatible, read, screenshot, 'frozen', { frozen: true });
  });
}
