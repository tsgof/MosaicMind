import { selectMarkdownDisplay } from './select-markdown-display.mjs';
import { waitForSavedMarkdown } from './wait-for-saved-markdown.mjs';
import { openPageEditorOptions } from './page-appearance-controls.mjs';

const fixture = '合成【夹具】。\n\n行内代码 `x：：y`';
const standardResult = fixture.replace('【', '[');
const expected = standardResult.replace('：y', ':y');

export async function checkNativeHalfWidth(page, { restart, check, shot }) {
  const button = name => page.getByRole('button', { name, exact: true });
  const cm = page.locator('.markdown-source .cm-content');
  const native = page.locator('textarea.markdown-native-input');
  const source = () => cm.evaluate(node => node.cmTile.root.view.state.doc.toString());
  if (!await cm.count()) {
    if (restart) {
      if (!await page.locator('.note-list-item').first().isVisible() && await button('显示导航').isVisible()) await button('显示导航').click();
      await page.locator('.note-list-item').first().click();
    } else await page.getByText('新建笔记', { exact: true }).click();
  }
  await selectMarkdownDisplay(page, '源码');
  if (restart) {
    await waitForSavedMarkdown(page, expected);
    check('cold restart restores the exact saved Markdown', await source() === expected);
    await shot('half-width-restart');
    return;
  }
  async function setInput(input) {
    await openPageEditorOptions(page);
    await page.getByRole('combobox', { name: '正文输入方式' }).selectOption(input);
    await button('页面与阅读').click();
  }
  await setInput('standard');
  await cm.click();
  await page.keyboard.insertText(fixture);
  const marker = cm.locator('.cm-fullWidth').filter({ hasText: '【' });
  await shot('half-width-standard-mark');
  await marker.click({ modifiers: ['Control'] });
  check('WebView2 Ctrl+click converts the clicked glyph only', await source() === standardResult);
  await setInput('compatible');
  await native.press('Control+End');
  await native.press('ArrowLeft');
  await native.press('ArrowLeft');
  await native.press('Shift+ArrowLeft');
  await page.waitForFunction(() => {
    const state = document.querySelector('.cm-content').cmTile.root.view.state;
    const from = state.doc.toString().lastIndexOf('：');
    return state.selection.main.from === from && state.selection.main.to === from + 1;
  });
  await page.keyboard.press('Control+Shift+p');
  const search = page.getByRole('combobox', { name: '搜索命令' });
  await search.fill('转半角');
  await shot('half-width-compatible-command');
  await search.press('Enter');
  check('compatible WebView2 converts the selected glyph and restores native focus', await source() === expected &&
    await native.evaluate(node => node === document.activeElement));
  await native.press('Control+z');
  check('one compatible undo leaves the prior standard edit intact', await source() === standardResult);
  await native.press('Control+y');
  await waitForSavedMarkdown(page, expected);
  check('redo persists the exact single-glyph edits in SQLite', await source() === expected);
  await shot('half-width-compatible-saved');
}
