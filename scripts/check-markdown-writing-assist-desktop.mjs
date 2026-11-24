import assert from 'node:assert/strict';
import { writingAssistFixture as fixture } from './cherry-writing-assist-fixture.mjs';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';
import { waitForSavedMarkdown } from './wait-for-saved-markdown.mjs';

export async function checkNativeWritingAssist(page, { restart, check, shot }) {
  const button = name => page.getByRole('button', { name, exact: true });
  const source = page.locator('textarea.markdown-native-input');
  // Compatible input may project one block; the textarea value is not the document.
  const editor = () => page.locator('.cm-content').evaluate(node => {
    const { doc, selection } = node.cmTile.root.view.state;
    return { source: doc.toString(), from: selection.main.from, to: selection.main.to };
  });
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
      (await editor()).source === expected && await list.count() === 0 && !!await waitForSavedMarkdown(page, expected));
    await shot('writing-assist-restart');
    return;
  }
  const appearance = button('页面与阅读');
  await appearance.click();
  await page.getByRole('combobox', { name: '正文输入方式' }).selectOption('compatible');
  await appearance.click();
  await source.fill(fixture);
  await waitForSavedMarkdown(page, fixture);
  await selectMarkdownDisplay(page, '分栏');
  const place = () => source.evaluate(node => {
    const view = node.closest('.cm-editor').querySelector('.cm-content').cmTile.root.view;
    node.focus({ preventScroll: true });
    view.dispatch({ selection: { anchor: view.state.doc.line(2).from }, scrollIntoView: true });
  });
  await place();
  await bar.waitFor();
  await button('文字颜色').click();
  await page.getByRole('tab', { name: '背景', exact: true }).click();
  await button('纯色').click();
  await page.getByLabel('背景颜色', { exact: true }).fill('#17213a');
  await page.getByRole('tab', { name: '文字', exact: true }).click();
  await page.getByRole('textbox', { name: '文字颜色 HEX' }).fill('#f8df9c');
  await button('应用颜色').click();
  await page.keyboard.press('Escape');
  await place();
  await bar.waitFor();
  await page.waitForFunction(() => {
    const bar = document.querySelector('.cherry-floatmenu:not([hidden])');
    return bar && getComputedStyle(bar).backgroundColor === 'rgb(23, 33, 58)' &&
      getComputedStyle(bar.querySelector('svg path')).fill === 'rgb(248, 223, 156)';
  });
  check('WebView2 toolbar follows real dark background and manual text settings without changing Markdown', (await editor()).source === fixture);
  await shot('writing-assist-native-dark-colors');
  await source.press('Alt+F10');
  await page.waitForFunction(() => document.activeElement.title === '一级标题');
  await shot('writing-assist-native-toolbar');
  await page.keyboard.press('Escape');
  await bar.waitFor({ state: 'hidden' });
  check('compatibility input restores focus and preserves source when closing the toolbar',
    (await editor()).source === fixture && await source.evaluate(node => node === document.activeElement));
  await source.pressSequentially('```js');
  await list.getByRole('option', { name: 'js', exact: true }).waitFor();
  await source.press('ArrowDown');
  await shot('writing-assist-native-candidates');
  await source.press('Enter');
  const completed = await editor();
  check('selected language completes an exact fenced block and places the caret in its body',
    completed.source === expected && completed.from === expected.indexOf('```js\n') + '```js\n'.length && completed.to === completed.from);
  await source.press('Control+z');
  check('one undo restores only the typed opener, without reopening the popup',
    (await editor()).source === fixture.replace('\n\nBody', '\n```js\nBody') && await list.count() === 0);
  await source.press('Control+y');
  check('redo persists byte-exact source to the isolated SQLite note', (await editor()).source === expected && !!await waitForSavedMarkdown(page, expected));
  await shot('writing-assist-native-completed');
}
