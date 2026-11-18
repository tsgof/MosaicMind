import { cellMatrix, pastedTable, pasteSource, pasteSyntheticText, pasteTable, tableClipboard } from './markdown-table-paste-fixture.mjs';

export async function checkMarkdownTablePaste(page, check, shot) {
  if (process.argv.includes('--table-paste-negative-control')) {
    let intercepted = false;
    await page.route('**/src/editor/markdownTablePaste.ts*', async route => {
      const response = await route.fetch(), original = await response.text();
      const body = original.replace('next.splice(column, incoming.length, ...incoming);', 'void incoming;');
      intercepted ||= body !== original;
      await route.fulfill({ response, body });
    });
    await page.reload();
    if (!intercepted) throw new Error('Paste negative control did not intercept writing the staged cells');
  }
  const source = () => page.evaluate(() => window.editorAcceptance.store.getState().session.draft.content.source);
  const button = name => page.getByRole('button', { name, exact: true });
  const cell = (row, column) => page.getByRole('textbox', { name: `第${row}行 第${column}列`, exact: true });
  const anchor = cell(1, 2), last = cell(2, 3);
  await page.evaluate(source => {
    const view = window.editorAcceptance.view();
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: source } });
  }, pasteSource);
  await page.getByRole('cell', { name: '甲', exact: true }).waitFor();
  await button('编辑表格').click();
  await anchor.focus();
  check('ordinary single-cell paste is not intercepted', !await pasteSyntheticText(anchor, '单格文本'));
  await anchor.dispatchEvent('compositionstart');
  check('composition does not intercept clipboard or stage a matrix', !await pasteSyntheticText(anchor) && await button('应用到正文').isDisabled());
  await anchor.dispatchEvent('compositionend');
  check('matrix paste is handled by the table field', await pasteSyntheticText(anchor));
  check('matrix stages exact four cells, clears a blank, and does not write Markdown', await anchor.inputValue() === '12' && await cell(1, 3).inputValue() === '**井|然**' && await cell(2, 2).inputValue() === '3' && await last.inputValue() === '' && await cell(1, 1).inputValue() === 'A' && await source() === pasteSource);
  check('staging keeps input focus and announces matrix dimensions', await anchor.evaluate(node => node === document.activeElement) && await page.getByText(/已暂存 2 行 × 2 列/).isVisible());
  await shot('table-paste-staged');
  await last.focus();
  check('out-of-bounds paste is handled atomically with an explanation', await pasteSyntheticText(last) && await page.getByText(/粘贴范围超出表格/).isVisible() && await last.inputValue() === '' && await anchor.inputValue() === '12');
  await anchor.focus();
  check('ragged paste does not partially replace previously staged cells', await pasteSyntheticText(anchor, 'a\tb\nc') && await page.getByText(/每行列数相同/).isVisible() && await anchor.inputValue() === '12' && await source() === pasteSource);
  await button('关闭表格编辑').click();
  check('staged paste cannot close without explicit discard', await button('放弃并关闭').isVisible());
  await button('继续编辑').click();
  await button('应用到正文').click();
  const expected = pasteSource.replace(pasteTable, pastedTable);
  check('one apply writes exact escaped Markdown and preserves neighboring text', await source() === expected);
  await shot('table-paste-applied');
  await button('关闭表格编辑').click();
  await button('撤销编辑').click();
  check('one undo restores the entire exact source', await source() === pasteSource);

  const snapshot = await page.evaluate(() => {
    const { session } = window.editorAcceptance.store.getState();
    return { projectId: null, noteId: session.noteId, sessionId: session.sessionId, localVersion: session.localVersion, expectedRevision: session.baseRevision };
  });
  const args = { ...snapshot, operationId: crypto.randomUUID(), plan: { source: pasteSource, tableFrom: pasteSource.indexOf(pasteTable), paste: { row: 1, column: 1, cells: cellMatrix } } };
  const call = args => page.evaluate(async args => (await window.editorAcceptance.mcp.handle({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'markdown_table_paste_v1', arguments: args } })).result?.structuredContent, args);
  const receipt = await call(args);
  check('MCP paste matches exact UI, reuses the original receipt, and rejects another stale operation', receipt?.state === 'draft_applied' && await source() === expected && JSON.stringify(await call(args)) === JSON.stringify(receipt) && (await call({ ...args, operationId: crypto.randomUUID() })).state === 'conflict');
  await button('撤销编辑').click();
  check('MCP paste has one exact undo', await source() === pasteSource);

  await page.setViewportSize({ width: 560, height: 700 });
  await page.evaluate(() => document.documentElement.dataset.theme = 'light');
  await page.getByRole('cell', { name: '甲', exact: true }).waitFor();
  await button('编辑表格').click();
  await anchor.focus();
  await pasteSyntheticText(anchor, tableClipboard);
  await shot('table-paste-narrow-light');
  await page.evaluate(() => window.editorAcceptance.view().dispatch({ changes: { from: 0, insert: '过期快照\n' } }));
  check('stale matrix keeps its staged value but cannot apply or replace the updated source', await button('应用到正文').isDisabled() && await anchor.inputValue() === '12' && await source() === '过期快照\n' + pasteSource);
}
