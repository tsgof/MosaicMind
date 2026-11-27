import { selectMarkdownDisplay } from './select-markdown-display.mjs';
import { waitForSavedMarkdown } from './wait-for-saved-markdown.mjs';
import { openPageEditorOptions } from './page-appearance-controls.mjs';

const fixture = '今天是重阳节。';
const expected = fixture + ':pinyin[搬]{reading="bān"}';

export async function checkNativePinyin(page, { restart, check, shot }) {
  const button = name => page.getByRole('button', { name, exact: true });
  const editor = page.locator('textarea.markdown-native-input');
  const source = () => page.locator('.cm-content').evaluate(node => node.cmTile.root.view.state.doc.toString());
  const panel = page.getByRole('group', { name: '拼音选项' });
  const ruby = page.locator('.markdown-preview-body ruby rt');
  if (!await page.locator('.cm-editor').count()) {
    if (restart) {
      const show = button('显示导航');
      if (!await page.locator('.note-list-item').first().isVisible() && await show.isVisible()) await show.click();
      await page.locator('.note-list-item').first().click();
    } else await page.getByText('新建笔记', { exact: true }).click();
  }
  if (restart) {
    await selectMarkdownDisplay(page, '分栏');
    await ruby.waitFor();
    check('restart preserves exact source, reading and closed form', await source() === expected &&
      await ruby.textContent() === 'bān' && !await panel.count());
    await shot('pinyin-restart');
    return;
  }
  await selectMarkdownDisplay(page, '源码');
  await openPageEditorOptions(page);
  await page.getByRole('combobox', { name: '正文输入方式' }).selectOption('compatible');
  await button('页面与阅读').click();
  await editor.fill(fixture);
  await editor.press('Control+End');
  await button('拼音').click();
  await panel.getByRole('textbox', { name: '汉字' }).fill('搬');
  const reading = panel.getByRole('textbox', { name: '拼音' });
  await reading.fill('bān');
  await shot('pinyin-native-form');
  await reading.press('Enter');
  check('compatible WebView2 inserts one annotation and returns focus', await source() === expected &&
    await editor.evaluate(node => node === document.activeElement));
  await editor.press('Control+z');
  check('undo restores exact source', await source() === fixture);
  await editor.press('Control+y');
  await waitForSavedMarkdown(page, expected);
  await selectMarkdownDisplay(page, '分栏');
  await ruby.waitFor();
  check('redo persists the annotation in SQLite and paints native ruby', await source() === expected && await ruby.textContent() === 'bān');
  await shot('pinyin-native-split');
}
