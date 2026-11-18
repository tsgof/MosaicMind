import { sortTable, sortTableAscending, sortTableSource } from './markdown-table-sort-fixture.mjs';

export async function checkMarkdownTableSort(page, check, shot) {
  if (process.argv.includes('--table-sort-negative-control')) {
    let intercepted = false;
    await page.route('**/src/editor/markdownTableSort.ts*', async route => {
      const response = await route.fetch(), original = await response.text();
      const body = original.replace(/entries\.sort\(\(a, b\) => \{/, '$& return 0;');
      intercepted ||= body !== original;
      await route.fulfill({ response, body });
    });
    await page.reload();
    if (!intercepted) throw new Error('Sort negative control did not intercept the comparator');
  }
  const source = () => page.evaluate(() => window.editorAcceptance.store.getState().session.draft.content.source);
  const button = name => page.getByRole('button', { name, exact: true });
  const cell = (r, c) => page.getByRole('textbox', { name: `第${r}行 第${c}列`, exact: true });
  const waitForSource = expected => page.waitForFunction(source => window.editorAcceptance.store.getState().session.draft.content.source === source, expected);
  await page.evaluate(source => {
    const view = window.editorAcceptance.view();
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: source } });
  }, sortTableSource);
  await page.getByRole('cell', { name: 'A10', exact: true }).waitFor();
  await button('编辑表格').click();
  await cell(1, 2).focus();
  await page.getByRole('combobox', { name: '表格排序方式' }).selectOption('number');
  await button('当前列升序').focus();
  await page.keyboard.press('Enter');
  check('numeric sort stages exact row order and does not write Markdown', await cell(1, 1).inputValue() === 'A01' && await cell(3, 1).inputValue() === 'A10' && await source() === sortTableSource);
  check('keyboard sort stays focused and keeps the selected column alignment', await button('当前列升序').evaluate(node => node === document.activeElement) && await page.getByRole('combobox', { name: '当前列对齐' }).inputValue() === 'right');
  await shot('table-sort-staged');
  await button('关闭表格编辑').click();
  check('closing staged sorting requires an explicit discard', await button('放弃并关闭').isVisible());
  await button('继续编辑').click();
  await button('应用到正文').click();
  const ascending = sortTableSource.replace(sortTable, sortTableAscending);
  check('apply only reorders raw data lines, preserving whitespace and surrounding source', await source() === ascending);
  await shot('table-sort-applied');
  await button('当前列升序').click();
  check('same order does not create another staged write', await button('应用到正文').isDisabled());
  await button('关闭表格编辑').click();
  await button('撤销编辑').click();
  await waitForSource(sortTableSource);
  check('one undo restores the exact original source', true);

  const { snapshot, tableFrom } = await page.evaluate(() => {
    const { session } = window.editorAcceptance.store.getState();
    return { snapshot: { projectId: null, noteId: session.noteId, sessionId: session.sessionId, localVersion: session.localVersion, expectedRevision: session.baseRevision }, tableFrom: session.draft.content.source.indexOf('| 产品') };
  });
  const args = { ...snapshot, operationId: crypto.randomUUID(), plan: { source: sortTableSource, tableFrom, sort: { column: 1, by: 'number', direction: 'asc' } } };
  const call = args => page.evaluate(async args => (await window.editorAcceptance.mcp.handle({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'markdown_table_sort_v1', arguments: args } })).result?.structuredContent, args);
  const receipt = await call(args);
  check('MCP sorts the mounted editor with the identical byte-exact result', receipt?.state === 'draft_applied' && await source() === ascending);
  check('MCP returns original receipt and rejects a new stale request', JSON.stringify(await call(args)) === JSON.stringify(receipt) && (await call({ ...args, operationId: crypto.randomUUID() })).state === 'conflict');
  await button('撤销编辑').click();
  check('MCP sort shares the same one-step editor undo', await source() === sortTableSource);

  await page.getByRole('cell', { name: 'A10', exact: true }).waitFor();
  await button('编辑表格').click();
  await cell(1, 1).focus();
  await page.getByRole('combobox', { name: '表格排序方式' }).selectOption('number');
  await button('当前列升序').click();
  check('non-decimal columns explain the rejection and remain unstaged', await page.getByText(/数字排序只接受十进制/).isVisible() && await button('应用到正文').isDisabled() && await source() === sortTableSource);
  await page.setViewportSize({ width: 560, height: 700 });
  await page.evaluate(() => document.documentElement.dataset.theme = 'light');
  await page.getByRole('combobox', { name: '表格排序方式' }).selectOption('text');
  await button('当前列升序').click();
  check('narrow light mode keeps sorting controls and a staged row available', await button('当前列降序').isVisible() && await cell(1, 1).inputValue() === 'A01' && await source() === sortTableSource);
  await shot('table-sort-narrow-light');
  await page.evaluate(() => window.editorAcceptance.view().dispatch({ changes: { from: 0, insert: '旧快照\n' } }));
  check('a stale snapshot locks sorting and applying but preserves the staged rows', await button('当前列降序').isDisabled() && await button('应用到正文').isDisabled() && await cell(1, 1).inputValue() === 'A01' && await source() === '旧快照\n' + sortTableSource);
}
