import { hoverPreviewTableBoundary } from './hover-preview-table-boundary.mjs';
import assert from 'node:assert/strict';
import { waitForSavedMarkdown } from './wait-for-saved-markdown.mjs';

// Runs only after the shared harness verified the synthetic production identity.
export async function checkNativePreviewTableActions(page, { body, button, check, shot }) {
  const original = await body.inputValue();
  const firstHeader = page.locator('.markdown-preview-body table').first().locator('th').filter({ hasText: /^名称$/u });
  const trigger = button('行列操作').first();
  const scope = page.getByRole('group', { name: '表格行列操作', exact: true });
  await page.waitForFunction(() => document.querySelector('.markdown-preview').getAttribute('aria-busy') === 'false');
  await trigger.press('Enter');
  await scope.waitFor();
  await shot('direct-actions');
  await firstHeader.click();
  await scope.getByRole('button', { name: '右对齐', exact: true }).click();
  const expected = original.replace('| :--- | :---: |', '| ---: | :---: |');
  assert.notEqual(expected, original);
  check('native direct action edits only the fixed alignment delimiter', await body.inputValue() === expected);
  await firstHeader.and(page.locator('[align=right]')).waitFor();
  check('native direct edit restores focus to the preview disclosure', await trigger.evaluate(el => el === document.activeElement));
  await button('撤销编辑').click();
  check('native direct edit has one exact undo', await body.inputValue() === original);
  await button('重做编辑').click();
  check('native direct edit has one exact redo', await body.inputValue() === expected);
  await page.waitForFunction(() => document.querySelector('.markdown-preview').getAttribute('aria-busy') === 'false');
  const edge = await hoverPreviewTableBoundary(page, firstHeader, 'row');
  await edge.waitFor();
  check('native row boundary offers insertion without opening the panel', await scope.count() === 0 && await body.inputValue() === expected);
  await shot('edge-insert');
  await edge.click();
  check('native boundary adds precisely one row after the header', await body.inputValue() === expected.replace('| ---: | :---: |', '| ---: | :---: |\n|  |  |'));
  await button('撤销编辑').click();
  check('one native undo restores the exact original row structure', await body.inputValue() === expected);
  await waitForSavedMarkdown(page, expected);
  check('native direct edit reaches SQLite through normal autosave', true);
}
