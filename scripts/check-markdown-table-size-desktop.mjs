import { openPageEditorOptions } from './page-appearance-controls.mjs';
import path from 'node:path';
import fs from 'node:fs';
import { tableSizeFixture as fixture } from './cherry-workbench-source.mjs';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';
import { waitForSavedMarkdown } from './wait-for-saved-markdown.mjs';

// Called only after the shared Release driver verifies application/process/storage and bundle identity.
export async function checkNativeTableSize(page, { restart, out, check, shot }) {
  if (!(await page.locator('.cm-editor').count())) {
    if (await page.locator('.note-list-item').count()) await page.locator('.note-list-item').first().click();
    else if (!restart) await page.locator('[aria-label="新建笔记"]').click();
  }
  await page.locator('.cm-editor').waitFor();
  const button = (name) => page.getByRole('button', { name, exact: true });
  const native = page.locator('textarea.markdown-native-input'),
    grid = page.getByRole('grid', { name: '表格尺寸' });
  const data = '\n\n| Header | Header |\n| ------ | ------ |\n| Sample | Sample |\n| Sample | Sample |\n\n';
  const expected = data + fixture;
  if (restart) {
    await native.waitFor();
    check(
      'T04 restart has same committed source without a transient picker',
      (await native.inputValue()) === expected && (await grid.count()) === 0,
    );
    await shot('t04-restart');
    return;
  }
  await selectMarkdownDisplay(page, '源码');
  await openPageEditorOptions(page);
  await page.getByRole('combobox', { name: '正文输入方式' }).selectOption('compatible');
  await button('页面与阅读').click();
  await native.fill(fixture);
  await selectMarkdownDisplay(page, '分栏');
  await native.press('Control+Home');
  const open = async () => {
    await button('表格').click();
    await button('新建表格').click();
    await grid.waitFor();
  };
  await open();
  check(
    'T04 desktop picker opens at original dimensions without changing source',
    (await grid.getByRole('gridcell').count()) === 81 && (await native.inputValue()) === fixture,
  );
  const first = grid.getByRole('gridcell', { name: '1 列 × 1 数据行', exact: true });
  await first.press('ArrowRight');
  await page.keyboard.press('ArrowDown');
  check(
    'T04 native WebView2 exposes keyboard focus and correct highlighted rectangle',
    (await grid.getByRole('gridcell', { name: '2 列 × 2 数据行' }).evaluate((el) => el === document.activeElement)) &&
      (await grid.locator('td.active').count()) === 4,
  );
  await shot('t04-grid');
  await page.keyboard.press('Enter');
  await grid.waitFor({ state: 'detached' });
  await page.waitForFunction(() => document.activeElement.matches('textarea.markdown-native-input'));
  const table = page.locator('.markdown-preview-body table');
  await table.waitFor();
  check(
    'T04 desktop writes the matching physical table and restores native input focus',
    (await native.inputValue()) === expected &&
      (await table.locator('thead th').count()) === 2 &&
      (await table.locator('tbody tr').count()) === 2,
  );
  await native.press('Control+z');
  check('T04 one native undo restores the full source', (await native.inputValue()) === fixture);
  await native.press('Control+Home');
  await open();
  await grid.getByRole('gridcell', { name: '2 列 × 2 数据行' }).click();
  await waitForSavedMarkdown(page, expected);
  check('T04 commits exact source via the normal SQLite save path', true);
  fs.writeFileSync(path.join(out, 'table-size-saved.md'), expected);
  await shot('t04-inserted');
}
