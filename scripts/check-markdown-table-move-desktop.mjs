import { pointIn, startTableDrag } from './drag-preview-table.mjs';
import assert from 'node:assert/strict';
import { tableMoveBefore, tableMoveRow, tableMoveColumn } from './markdown-table-move-fixture.mjs';
import { waitForSavedMarkdown } from './wait-for-saved-markdown.mjs';

export async function checkNativeMarkdownTableMove(page, { call, tools, noteId, body, button, check, shot }) {
  const original = (await body.inputValue()) + `\n\n${tableMoveBefore}\n\n移动尾部原文  \n`;
  await body.fill(original);
  await waitForSavedMarkdown(page, original);
  const target = page.locator('.markdown-preview-body .preview-table').last();
  await target.getByRole('cell', { name: '乙', exact: true }).waitFor();
  const scope = page.getByRole('group', { name: '表格行列操作', exact: true });
  await target.getByRole('button', { name: '行列操作', exact: true }).press('Enter');
  await scope.getByRole('combobox', { name: '目标行' }).selectOption('1');
  await shot('move-row-menu');
  await scope.getByRole('button', { name: '下移行', exact: true }).press('Enter');
  check('WebView2 keyboard moves raw rows in the working draft', await body.inputValue() === original.replace(tableMoveBefore, tableMoveRow));
  await button('撤销编辑').click();
  check('WebView2 undo restores every byte of the original rows', await body.inputValue() === original);
  await waitForSavedMarkdown(page, original);

  const rows = target.locator('tbody tr');
  await rows.last().getByRole('cell', { name: '乙', exact: true }).waitFor();
  await page.waitForFunction(() => document.querySelector('.markdown-preview').getAttribute('aria-busy') === 'false');
  await rows.last().scrollIntoViewIfNeeded();
  await startTableDrag(page, target, 'row', rows.first().locator('td').first());
  await page.mouse.move(...await pointIn(rows.last().locator('td').first()), { steps: 6 });
  await target.locator('.preview-table-drop-line').waitFor({ timeout: 5000 });
  check('WebView2 drag previews the row landing position without writing', await body.inputValue() === original);
  await shot('drag-row-pending');
  await page.mouse.up();
  check('WebView2 drop applies only the fixed table row move', await body.inputValue() === original.replace(tableMoveBefore, tableMoveRow));
  await button('撤销编辑').click();
  check('WebView2 drag undo restores the exact source', await body.inputValue() === original);
  await waitForSavedMarkdown(page, original);

  check('real SDK lists the separate move tool', tools.tools.some(tool => tool.name === 'markdown_table_move_v1'));
  const state = await call('notes_state', { projectId: null, noteId });
  const fixed = { projectId: null, noteId, sessionId: state.sessionId, localVersion: state.localVersion, expectedRevision: state.revision };
  const tables = await call('markdown_tables_v1', fixed);
  assert.equal(tables.tables.at(-1).tableFrom, original.indexOf(tableMoveBefore));
  const args = { ...fixed, operationId: crypto.randomUUID(), plan: { source: original, tableFrom: tables.tables.at(-1).tableFrom,
    move: { kind: 'move_column', from: 2, to: 0 } } };
  const expected = original.replace(tableMoveBefore, tableMoveColumn);
  const first = await call('markdown_table_move_v1', args);
  check('real SDK moves across multiple positions and updates the editor', first.state === 'draft_applied' && await body.inputValue() === expected);
  await target.locator('th').first().filter({ hasText: 'T02备注' }).waitFor();
  check('real tool synchronizes moved alignment into the WebView', await target.locator('th').first().getAttribute('align') === 'center');
  assert.deepEqual(await call('markdown_table_move_v1', args), first);
  check('real SDK returns the fixed original receipt; a fresh stale operation cannot write', (await call('markdown_table_move_v1', { ...args, operationId: crypto.randomUUID() })).state === 'conflict');
  await waitForSavedMarkdown(page, expected);
  check('native tool move reaches SQLite through normal autosave', await body.inputValue() === expected);
  await shot('move-column-sdk');
}
