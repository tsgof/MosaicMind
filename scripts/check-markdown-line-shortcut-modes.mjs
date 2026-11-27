import assert from 'node:assert/strict';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';
import { checkExistingLineEditing, lineEditingCases, lineEditingFixture } from './cherry-line-editing-cases.mjs';
import { checkLineShortcuts, checkSelectLineShortcut, lineShortcutCases, lineShortcutFixture, placeLineShortcutCaret, readLineSelection, readLineShortcutEditor } from './cherry-line-shortcut-cases.mjs';

export async function checkLineShortcutBrowser({ page, chooseInput, check, button, help, close, screenshot }) {
  const read = () => readLineShortcutEditor(page);
  const placeProjectedCaret = async editor => {
    await page.locator('.cm-content').evaluate(node => node.cmTile.root.view.dispatch({ selection: { anchor: 5 } }));
    await editor.focus();
  };
  await chooseInput('standard'); await selectMarkdownDisplay(page, '分栏');
  await page.setViewportSize({ width: 1200, height: 800 });
  await page.emulateMedia({ forcedColors: 'none', reducedMotion: 'no-preference' });
  await page.evaluate(() => { document.documentElement.dataset.theme = 'light'; });
  await page.locator('.markdown-source .cm-content').fill(lineShortcutFixture);
  await check('line-shortcut-builtin-rows-and-toggle', async () => {
    await help.click(); await button('禁用自定义快捷键').click();
    const builtin = page.getByRole('tabpanel', { name: '内置快捷键' });
    await page.getByRole('tab', { name: '内置快捷键' }).click();
    for (const { label } of lineShortcutCases) await builtin.getByText(label, { exact: true }).waitFor();
    for (const { label, cap } of lineEditingCases) {
      assert.equal(await builtin.locator('li').filter({ has: page.getByText(label, { exact: true }) }).locator('kbd').textContent(), cap);
    }
    await screenshot('line-shortcut-builtin-rows');
    await close();
  });
  for (const [input, selector] of [['standard', '.markdown-source .cm-content'], ['compatible', '.markdown-native-input']]) {
    for (const display of ['源码', '分栏']) {
      await check(`existing-line-editing-${input}-${display}`, async () => {
        await chooseInput(input); await selectMarkdownDisplay(page, display);
        const editor = page.locator(selector);
        await editor.fill(lineEditingFixture);
        await checkExistingLineEditing(editor, read, undefined, { host: true });
        await editor.fill(lineShortcutFixture);
      });
    }
  }
  for (const [input, display, selector] of [
    ['standard', '分栏', '.markdown-source .cm-content'], ['standard', '即时编辑', '.cm-live-markdown .cm-content'],
    ['compatible', '源码', '.markdown-native-input'], ['compatible', '即时编辑', '.cm-native-live .markdown-native-input'],
  ]) {
    await check(`line-shortcut-${input}-${display}`, async () => {
      await chooseInput(input); await selectMarkdownDisplay(page, display);
      const editor = page.locator(selector);
      // Seed the fixed caret in the projected live block; visual ArrowDown
      // across the native overlay is not the feature under test here.
      const place = input === 'compatible' && display === '即时编辑'
        ? () => placeProjectedCaret(editor) : undefined;
      await checkLineShortcuts(editor, read, id => screenshot(`line-${input}-${display}-${id}`), place);
      const draftVersion = () => page.evaluate(() => window.editorAcceptance.store.getState().session.localVersion);
      const before = await draftVersion();
      await checkSelectLineShortcut(editor, page, () => screenshot(`select-line-${input}-${display}`), place);
      assert.equal(await draftVersion(), before);
    });
  }
  await check('line-shortcut-composition-and-boundaries', async () => {
    await chooseInput('compatible'); await selectMarkdownDisplay(page, '源码');
    const editor = page.locator('.markdown-native-input');
    await placeLineShortcutCaret(editor);
    const before = await readLineSelection(page);
    await editor.dispatchEvent('compositionstart', { bubbles: true });
    await editor.press('Control+KeyL');
    assert.deepEqual(await readLineSelection(page), before);
    for (const key of [...lineShortcutCases.map(item => item.key), ...lineEditingCases.map(item => item.chord)]) await editor.press(key);
    await editor.dispatchEvent('compositionend', { bubbles: true });
    assert.equal((await read()).source, lineShortcutFixture);
    await editor.press('Control+Home'); await editor.press('Control+Shift+ArrowUp');
    await editor.press('Control+End'); await editor.press('Control+Shift+ArrowDown');
    assert.equal((await read()).source, lineShortcutFixture);
  });
  await check('line-shortcut-search-field-and-frozen', async () => {
    await page.locator('.markdown-native-input').press('Control+f');
    const field = page.locator('.markdown-find').getByRole('textbox', { name: '查找文本' });
    await field.waitFor();
    const before = await readLineSelection(page);
    await field.press('Control+KeyL');
    assert.deepEqual(await readLineSelection(page), before);
    for (const key of [...lineShortcutCases.map(item => item.key), ...lineEditingCases.map(item => item.chord)]) await field.press(key);
    assert.equal((await read()).source, lineShortcutFixture);
    await field.press('Escape');
    await page.evaluate(() => window.editorAcceptance.renderEditor(true));
    const editor = page.locator('.markdown-native-input');
    assert.equal(await editor.evaluate(node => node.readOnly), true);
    await checkSelectLineShortcut(editor, page, () => screenshot('select-line-frozen'), () => placeProjectedCaret(editor));
    for (const key of [...lineShortcutCases.map(item => item.key), ...lineEditingCases.map(item => item.chord)]) await editor.press(key);
    assert.equal((await read()).source, lineShortcutFixture);
  });
}
