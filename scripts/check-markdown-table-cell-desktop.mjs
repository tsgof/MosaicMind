import { openPageEditorOptions } from './page-appearance-controls.mjs';
import { tableCellFixture as fixture } from './cherry-workbench-source.mjs';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';
import { waitForSavedMarkdown } from './wait-for-saved-markdown.mjs';

export async function checkNativeTableCell(page, { restart, check, shot }) {
  if (!(await page.locator('.cm-editor').count())) {
    if (await page.locator('.note-list-item').count()) await page.locator('.note-list-item').first().click();
    else if (!restart) await page.locator('[aria-label="新建笔记"]').click();
  }
  await page.locator('.cm-editor').waitFor();
  const button = (name) => page.getByRole('button', { name, exact: true });
  const body = page.locator('textarea.markdown-native-input');
  // The compatibility input is a focus-bound buffer; the fixture is LF and the host document is the authoritative text projection.
  const source = () => page.locator('.cm-content').evaluate(node => node.cmTile.root.view.state.doc.toString());
  const widget = page.getByRole('group', { name: '单元格原位编辑' });
  const textbox = widget.getByRole('textbox');
  const cell = page.locator('.markdown-preview-body table').first().locator('tbody tr').first().locator('td').nth(1);
  const expectedSource = fixture.replace('| 普通 | 目标 |', '| 普通 | 桌面 \\| 单格<br>分行 |');
  if (restart) {
    await body.waitFor();
    await cell.waitFor();
    check(
      'T03 restart restores the persisted source and literal pipe as one cell, not temporary UI',
      (await source()) === expectedSource &&
        (await cell.locator('br').count()) === 1 &&
        !(await widget.count()),
    );
    await shot('t03-restart');
    return;
  }
  await selectMarkdownDisplay(page, '源码');
  await openPageEditorOptions(page);
  await page.getByRole('combobox', { name: '正文输入方式' }).selectOption('compatible');
  await button('页面与阅读').click();
  await body.fill(fixture);
  await selectMarkdownDisplay(page, '分栏');
  await cell.waitFor();
  await waitForSavedMarkdown(page, fixture);
  await cell.press('F2');
  await textbox.waitFor();
  check(
    'T03 WebView2 keyboard opens exactly the real preview cell',
    (await textbox.inputValue()) === '目标' && (await textbox.evaluate((node) => node === document.activeElement)),
  );
  await textbox.press('Tab');
  await page.waitForFunction(() => document.activeElement?.matches('.preview-inline-cell textarea') && document.activeElement.value === '**加粗**');
  await textbox.press('Shift+Tab');
  await page.waitForFunction(() => document.activeElement?.matches('.preview-inline-cell textarea') && document.activeElement.value === '目标');
  check('T03 WebView2 navigates across rows in both directions without writing', (await source()) === fixture);
  await textbox.fill('桌面 | 单格');
  await textbox.press('Control+End');
  await textbox.press('Enter');
  await textbox.press('z');
  check('T03 Enter stages a second line without changing source',
    (await source()) === fixture && (await textbox.inputValue()) === '桌面 | 单格\nz');
  await shot('t03-staged');
  await textbox.press('Escape');
  await widget.waitFor({ state: 'detached' });
  await page.waitForFunction(() => document.activeElement?.tagName === 'TD');
  check(
    'T03 desktop cancellation leaves all bytes intact and returns focus',
    (await source()) === fixture && (await cell.evaluate((node) => document.activeElement === node)),
  );
  await cell.press('Enter');
  await textbox.fill('桌面 | 单格\n分行');
  await textbox.press('Control+Shift+Enter');
  await cell.locator('br').waitFor({ state: 'attached' });
  await page.waitForFunction(() => document.activeElement?.matches('.preview-inline-cell textarea') && document.activeElement.value === '**加粗**');
  check('T03 WebView2 apply-and-advance selects the new cell only after the versioned preview',
    await textbox.evaluate(node => node.selectionStart === 0 && node.selectionEnd === node.value.length));
  await shot('t03-desktop-advance');
  await textbox.press('Escape');
  await widget.waitFor({ state: 'detached' });
  const expected = await source();
  check(
    'T03 desktop apply synchronizes source and preview through one set_cell transaction',
    expected === expectedSource && (await cell.locator('br').count()) === 1,
  );
  await button('撤销编辑').click();
  await cell.filter({ hasText: '目标' }).waitFor();
  check('T03 desktop one undo restores the exact source', (await source()) === fixture);
  await button('重做编辑').click();
  await cell.locator('br').waitFor({ state: 'attached' });
  await waitForSavedMarkdown(page, expected);
  check('T03 desktop redoes and persists exact source through SQLite', (await source()) === expected);
  await shot('t03-applied');
}
