import { selectMarkdownDisplay } from './select-markdown-display.mjs';
import { waitForSavedMarkdown } from './wait-for-saved-markdown.mjs';
import { openPageEditorOptions } from './page-appearance-controls.mjs';

const fixture = 'Formula template fixture';
const expected = `${fixture} $\\sqrt{u^2+v^2}$`;

export async function checkNativeFormulaTemplate(page, { restart, check, shot }) {
  const button = name => page.getByRole('button', { name, exact: true });
  const source = page.locator('textarea.markdown-native-input');
  const panel = page.getByRole('group', { name: '公式模板选择器' });
  if (!await page.locator('.cm-editor').count()) {
    const notes = page.locator('.note-list-item');
    if (restart) {
      const show = button('显示导航');
      if (!(await notes.first().isVisible()) && await show.isVisible()) await show.click();
      await notes.first().waitFor();
      check('restart opens only the saved synthetic note', await notes.count() === 1);
      await notes.first().click();
    } else await page.getByText('新建笔记', { exact: true }).click();
  }
  await selectMarkdownDisplay(page, '源码');
  if (restart) {
    check('restart preserves exact formula source without popup', await source.inputValue() === expected && !await panel.count());
    await shot('formula-template-restart');
    return;
  }
  await openPageEditorOptions(page);
  await page.getByRole('combobox', { name: '正文输入方式' }).selectOption('compatible');
  await button('页面与阅读').click();
  await source.fill(fixture);
  await source.press('Control+End');
  const open = async () => {
    await button('插入').click();
    await button('公式模板…').click();
    await panel.waitFor();
  };
  await open();
  await panel.getByRole('button', { name: '公式模板', exact: true }).click();
  await shot('formula-template-webview2');
  await panel.getByRole('button', { name: '斜边根式' }).press('Enter');
  await panel.waitFor({ state: 'hidden' });
  check('WebView2 applies the exact inline expression and returns focus', await source.inputValue() === expected &&
    await source.evaluate(node => node === document.activeElement));
  await source.press('Control+z');
  check('WebView2 one undo restores original source', await source.inputValue() === fixture);
  await source.press('Control+End');
  await open();
  await panel.getByRole('button', { name: '快捷工具', exact: true }).press('Escape');
  await panel.waitFor({ state: 'hidden' });
  check('WebView2 Escape returns to Insert without writing', await source.inputValue() === fixture &&
    await button('插入').evaluate(node => node === document.activeElement));
  await open();
  await panel.getByRole('button', { name: '公式模板', exact: true }).click();
  await panel.getByRole('button', { name: '斜边根式' }).click();
  await waitForSavedMarkdown(page, expected);
  await shot('formula-template-saved');
}
