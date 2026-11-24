import { openPageEditorOptions } from './page-appearance-controls.mjs';
import assert from 'node:assert/strict';
import { historical, current } from './cherry-history-fixture.mjs';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';
import { waitForSavedMarkdown } from './wait-for-saved-markdown.mjs';

// Run only via the native scenario dispatcher after it checks PID, EXE, appId,
// StartTime, storage path and the bundle. All rows must come from the real SQLite history.
export async function checkNativeHistoryDiff(page, { restart, check, shot }) {
  const button = name => page.getByRole('button', { name, exact: true });
  const editor = page.locator('textarea.markdown-native-input');
  if (!(await page.locator('.cm-editor').count())) {
    const note = page.locator('.note-list-item');
    if (restart) {
      if (!(await note.first().isVisible()) && await button('显示导航').isVisible()) await button('显示导航').click();
      await note.first().waitFor();
      assert.equal(await note.count(), 1, 'restart must reopen the existing synthetic note');
      await note.first().click();
    } else await page.locator('.view-empty').getByRole('button', { name: '新建笔记', exact: true }).click();
  }
  const savedSnapshot = () => page.evaluate(async () => {
    const invoke = window.__TAURI_INTERNALS__.invoke;
    const rows = await invoke('plugin:sql|select', { db: 'sqlite:mosaicmind.db', query: 'SELECT id,revision,content_json FROM notes WHERE deleted_at IS NULL', values: [] });
    if (rows.length !== 1) throw Error('Expected one isolated note');
    return { id: rows[0].id, revision: rows[0].revision, source: JSON.parse(rows[0].content_json).source };
  });
  await selectMarkdownDisplay(page, '源码');
  if (!restart) {
    await openPageEditorOptions(page);
    await page.getByRole('combobox', { name: '正文输入方式' }).selectOption('compatible');
    await button('页面与阅读').click();
    await editor.fill(historical);
    await waitForSavedMarkdown(page, historical);
    await editor.fill(current);
    await waitForSavedMarkdown(page, current);
  }
  const before = await savedSnapshot();
  check('synthetic current source is durable', before.source === current && before.revision >= 3);
  await button('文件').click();
  await page.getByText('查看版本历史…', { exact: true }).click();
  const dialog = page.getByRole('dialog', { name: '文档历史版本' });
  await dialog.getByRole('button', { name: /r2 ·/u }).click();
  const compare = dialog.getByRole('button', { name: '与当前已保存比较' });
  await compare.click();
  const rows = dialog.getByRole('region', { name: '差异行' });
  await rows.waitFor();
  const changes = await rows.locator('[data-history-line="add"], [data-history-line="remove"]').allTextContents();
  check('real persisted r2/r3 produce two ordered replacements and exact summary',
    JSON.stringify(changes) === JSON.stringify(['删除：− 第一处：旧标题', '新增：+ 第一处：新标题', '删除：− 第二处：旧说明', '新增：+ 第二处：新说明']) &&
    (await dialog.locator('.history-line-diff-summary').textContent()).includes('新增 2 行，删除 2 行') && await rows.getByText('上下文行 05').count() === 1);
  await rows.scrollIntoViewIfNeeded();
  await shot(restart ? 'history-diff-restart' : 'history-diff-webview2');
  await dialog.getByRole('button', { name: '与可见草稿比较' }).focus();
  await page.keyboard.press('Tab');
  check('keyboard reaches the diff pane', await rows.evaluate(node => node === document.activeElement));
  await page.keyboard.press('Tab');
  const disclosure = dialog.getByText('核对精确字符差异', { exact: true });
  check('keyboard reaches exact characters disclosure', await disclosure.evaluate(node => node === document.activeElement));
  await page.keyboard.press('Enter');
  await dialog.locator('.history-exact-disclosure pre').last().waitFor();
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  check('reading diff leaves editor source and SQLite revision untouched', await editor.inputValue() === current &&
    JSON.stringify(await savedSnapshot()) === JSON.stringify(before));
}
