import { openPageEditorOptions } from './page-appearance-controls.mjs';
﻿import { fixture } from './cherry-code-body-fixture.mjs';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';
import { waitForSavedMarkdown } from './wait-for-saved-markdown.mjs';

const marker = 'const marker = "保持";';
const last = fixture.lastIndexOf(marker) + marker.length;
const after = (text) => fixture.slice(0, last) + text + fixture.slice(last);

export async function checkNativeCodeBody(page, { restart, check, shot }) {
  if (!(await page.locator('.cm-editor').count())) {
    if (await page.locator('.note-list-item').count()) await page.locator('.note-list-item').first().click();
    else if (!restart) await page.locator('[aria-label="新建笔记"]').click();
  }
  const source = page.locator('textarea.markdown-native-input');
  const block = page.locator('.preview-code').filter({ hasText: marker }).nth(1);
  const pencil = block.getByRole('button', { name: '编辑代码正文' }).and(page.locator('button:enabled'));
  const overlay = page.getByRole('textbox', { name: '代码块正文（实时写回）' });
  const button = (name) => page.getByRole('button', { name, exact: true });
  if (restart) {
    await source.waitFor();
    await pencil.waitFor();
    check('restart restores exact persisted code and neither opens a second editor nor changes the other block',
      (await source.inputValue()) === after('AB') && !(await overlay.count()));
    await shot('r02-body-restart');
    return;
  }
  await selectMarkdownDisplay(page, '源码');
  await openPageEditorOptions(page);
  await page.getByRole('combobox', { name: '正文输入方式' }).selectOption('compatible');
  await button('页面与阅读').click();
  await source.fill(fixture);
  await selectMarkdownDisplay(page, '分栏');
  await pencil.press('Enter');
  await overlay.waitFor();
  await overlay.press('End');
  await page.keyboard.insertText('A');
  check('first character is reflected in native compatible source without Apply', (await source.inputValue()) === after('A'));
  await page.keyboard.insertText('B');
  check('second character preserves the fence and targets only the second duplicate', (await source.inputValue()) === after('AB'));
  await waitForSavedMarkdown(page, after('AB'));
  check('SQLite persists live edits while the overlay is still open', await overlay.isVisible());
  await shot('r02-body-desktop-live');
  await overlay.press('Escape');
  await overlay.waitFor({ state: 'detached' });
  check('Escape does not revert text which reached SQLite', (await source.inputValue()) === after('AB'));
  await button('撤销编辑').click();
  check('one undo of contiguous live typing restores exact pre-overlay text', (await source.inputValue()) === fixture);
  await button('重做编辑').click();
  await waitForSavedMarkdown(page, after('AB'));
  check('redo persists the exact same bytes for restart', (await source.inputValue()) === after('AB'));
}
