import assert from 'node:assert/strict';
import { cellMatrix, pastedTable, pasteSyntheticText, pasteTable } from './markdown-table-paste-fixture.mjs';
import { waitForSavedMarkdown } from './wait-for-saved-markdown.mjs';

export async function checkNativeMarkdownTablePaste(page, { call, tools, noteId, body, button, check, shot }) {
  const original = (await body.inputValue()) + `\n\n${pasteTable}\n\n粘贴尾部原文\n`;
  const expected = original.replace(pasteTable, pastedTable);
  await body.fill(original);
  await waitForSavedMarkdown(page, original);
  await page.getByRole('cell', { name: '甲', exact: true }).waitFor();
  await button('编辑表格').last().click();
  const cell = (row, column) => page.getByRole('textbox', { name: `第${row}行 第${column}列`, exact: true });
  await cell(1, 2).focus();
  check('WebView2 stages clipboard matrix and retains focus without writing source', await pasteSyntheticText(cell(1, 2)) && await cell(1, 2).inputValue() === '12' && await cell(2, 3).inputValue() === '' && await cell(1, 2).evaluate(node => node === document.activeElement) && await body.inputValue() === original);
  await shot('paste-staged');
  await button('应用到正文').click();
  await button('关闭表格编辑').click();
  check('WebView2 applies the exact complete matrix patch', await body.inputValue() === expected);
  await button('撤销编辑').click();
  check('WebView2 restores the exact matrix source in one undo', await body.inputValue() === original);

  const state = await call('notes_state', { projectId: null, noteId });
  const snapshot = { projectId: null, noteId, sessionId: state.sessionId, localVersion: state.localVersion, expectedRevision: state.revision };
  const { tables } = await call('markdown_tables_v1', snapshot);
  assert.equal(tables.at(-1).tableFrom, original.indexOf(pasteTable));
  check('real named-pipe SDK discovers the separate paste tool', tools.tools.some(tool => tool.name === 'markdown_table_paste_v1'));
  const args = { ...snapshot, operationId: crypto.randomUUID(), plan: { source: original, tableFrom: tables.at(-1).tableFrom, paste: { row: 1, column: 1, cells: cellMatrix } } };
  const receipt = await call('markdown_table_paste_v1', args);
  check('real SDK paste has the same exact patch as UI', receipt.state === 'draft_applied' && await body.inputValue() === expected);
  assert.deepEqual(await call('markdown_table_paste_v1', args), receipt);
  check('real SDK paste rejects another operation on an expired snapshot', (await call('markdown_table_paste_v1', { ...args, operationId: crypto.randomUUID() })).state === 'conflict');
  await waitForSavedMarkdown(page, expected);
  check('pasted Markdown round trips in the synthetic SQLite store', await body.inputValue() === expected);
}
