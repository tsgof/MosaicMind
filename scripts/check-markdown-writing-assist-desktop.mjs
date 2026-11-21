import assert from 'node:assert/strict';
import { writingAssistFixture as fixture } from './cherry-writing-assist-fixture.mjs';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';
import { waitForSavedMarkdown } from './wait-for-saved-markdown.mjs';

export async function checkNativeWritingAssist(page, { restart, check, shot }) {
  const button = name => page.getByRole('button', { name, exact: true });
  const source = page.locator('textarea.markdown-native-input');
  const list = page.getByRole('listbox', { name: '代码围栏语言候选' });
  const bar = page.getByRole('toolbar', { name: '空行插入' });
  const expected = fixture.replace('\n\nBody', '\n```js\n\n```\n\nBody');
  if (!(await page.locator('.cm-editor').count())) {
    if (restart) {
      const note = page.locator('.note-list-item');
      if (!(await note.first().isVisible()) && await button('显示导航').isVisible()) await button('显示导航').click();
      await note.first().waitFor();
      assert.equal(await note.count(), 1);
      await note.first().click();
    } else await page.locator('.view-empty').getByRole('button', { name: '新建笔记', exact: true }).click();
  }
  if (await button('隐藏导航').isVisible()) await button('隐藏导航').click();
  await selectMarkdownDisplay(page, '源码');
  if (restart) {
    await source.waitFor();
    check('normal restart preserves the completed source and does not reopen temporary candidates',
      await source.inputValue() === expected && await list.count() === 0 && !!await waitForSavedMarkdown(page, expected));
    await shot('writing-assist-restart');
    return;
  }
  const appearance = button('编辑外观');
  await appearance.click();
  await page.getByRole('combobox', { name: '正文输入方式' }).selectOption('compatible');
  await appearance.click();
  await source.fill(fixture);
  await waitForSavedMarkdown(page, fixture);
  await selectMarkdownDisplay(page, '分栏');
  await source.evaluate(node => {
    const at = node.value.indexOf('\n') + 1;
    node.focus(); node.setSelectionRange(at, at);
  });
  await bar.waitFor();
  await source.press('Alt+F10');
  await page.waitForFunction(() => document.activeElement.title === '一级标题');
  await shot('writing-assist-native-toolbar');
  await page.keyboard.press('Escape');
  await bar.waitFor({ state: 'hidden' });
  check('compatibility input restores focus and preserves source when closing the toolbar',
    await source.inputValue() === fixture && await source.evaluate(node => node === document.activeElement));
  await source.pressSequentially('```js');
  await list.getByRole('option', { name: 'js', exact: true }).waitFor();
  await source.press('ArrowDown');
  await shot('writing-assist-native-candidates');
  await source.press('Enter');
  check('selected language completes an exact fenced block and places the textarea selection in its body',
    await source.inputValue() === expected && await source.evaluate(node =>
      node.selectionStart === node.value.indexOf('```js\n') + '```js\n'.length && node.selectionEnd === node.selectionStart));
  await source.press('Control+z');
  check('one undo restores only the typed opener, without reopening the popup',
    await source.inputValue() === fixture.replace('\n\nBody', '\n```js\nBody') && await list.count() === 0);
  await source.press('Control+y');
  check('redo persists byte-exact source to the isolated SQLite note', await source.inputValue() === expected && !!await waitForSavedMarkdown(page, expected));
  await shot('writing-assist-native-completed');
}
