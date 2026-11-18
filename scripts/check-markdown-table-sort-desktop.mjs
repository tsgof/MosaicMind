import assert from 'node:assert/strict';
import { sortTable, sortTableAscending } from './markdown-table-sort-fixture.mjs';
import { waitForSavedMarkdown } from './wait-for-saved-markdown.mjs';

export async function checkNativeMarkdownTableSort(page, { call, tools, noteId, body, button, check, shot }) {
  const original = (await body.inputValue()) + `\n\n${sortTable}\n\n排序尾部原文\n`;
  const expected = original.replace(sortTable, sortTableAscending);
  await body.fill(original);
  await waitForSavedMarkdown(page, original);
  await page.getByRole('cell', { name: 'A10', exact: true }).waitFor();
  await button('编辑表格').last().click();
  await page.getByRole('textbox', { name: '第1行 第2列', exact: true }).focus();
  await page.getByRole('combobox', { name: '表格排序方式' }).selectOption('number');
  await button('当前列升序').click();
  check('WebView2 sorting stages the order without changing source', await page.getByRole('textbox', { name: '第1行 第1列', exact: true }).inputValue() === 'A01' && await body.inputValue() === original);
  await shot('sort-staged');
  await button('应用到正文').click();
  await button('关闭表格编辑').click();
  check('WebView2 applies only raw row reordering', await body.inputValue() === expected);
  await button('撤销编辑').click();
  check('WebView2 restores exact source in one undo', await body.inputValue() === original);

  const state = await call('notes_state', { projectId: null, noteId });
  const snapshot = { projectId: null, noteId, sessionId: state.sessionId, localVersion: state.localVersion, expectedRevision: state.revision };
  const { tables } = await call('markdown_tables_v1', snapshot);
  assert.equal(tables.at(-1).tableFrom, original.indexOf(sortTable));
  check('real named-pipe SDK discovers the separate sort tool', tools.tools.some(tool => tool.name === 'markdown_table_sort_v1'));
  const args = { ...snapshot, operationId: crypto.randomUUID(), plan: { source: original, tableFrom: tables.at(-1).tableFrom, sort: { column: 1, by: 'number', direction: 'asc' } } };
  const receipt = await call('markdown_table_sort_v1', args);
  check('real SDK sort writes the same byte-exact source delta', receipt.state === 'draft_applied' && await body.inputValue() === expected);
  assert.deepEqual(await call('markdown_table_sort_v1', args), receipt);
  check('real SDK sort rejects another operation on an expired snapshot', (await call('markdown_table_sort_v1', { ...args, operationId: crypto.randomUUID() })).state === 'conflict');
  await waitForSavedMarkdown(page, expected);
  check('sorted Markdown round trips in the synthetic SQLite store', await body.inputValue() === expected);
}
