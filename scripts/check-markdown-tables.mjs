import assert from 'node:assert/strict';

// Shared browser/WebView acceptance. Operates solely on the caller's verified
// synthetic identity; never opens a database, real application or user file.
export async function checkMarkdownTables(page, check, screenshot) {
  const button = name => page.getByRole('button', { name, exact: true });
  const cell = (row, column) => page.getByRole('textbox', { name: row ? `第${row}行 第${column}列` : `表头 第${column}列`, exact: true });
  const source = () => page.evaluate(() => window.editorAcceptance.store.getState().draft.content.source);
  const initial = await source();
  await button('分栏').click();
  await button('编辑表格').first().click();
  await cell(1, 1).waitFor();
  check('visual table loads exact inline Markdown', await cell(1, 1).inputValue() === '**加粗**');
  await cell(1, 1).fill('**可视编辑** | 🧩');
  await cell(1, 1).press('Tab');
  check('Tab moves focus to the next cell', await cell(1, 2).evaluate(node => node === document.activeElement));
  await cell(1, 2).press('Shift+Tab');
  check('Shift+Tab moves focus back', await cell(1, 1).evaluate(node => node === document.activeElement));
  await button('下方插入行').click();
  await cell(2, 2).fill('新行');
  await cell(2, 2).focus();
  await button('右侧插入列').click();
  check('insert column creates matching header and body cells', await cell(0, 4).count() === 1 && await cell(2, 4).count() === 1);
  await cell(0, 3).fill('进度');
  await cell(2, 3).fill('完成'); await cell(2, 3).focus();
  await page.getByRole('combobox', { name: '当前列对齐' }).selectOption('center');
  await page.waitForFunction(() => {
    const input = document.querySelector('input[aria-label="第2行 第3列"]');
    const paint = input?.parentElement.querySelector('.vector-field-paint');
    const text = paint?.querySelector('text');
    const clip = paint?.querySelector('clipPath rect');
    if (!text || !clip) return false;
    const bounds = text.getBBox();
    return Math.abs(bounds.x + bounds.width / 2 - (Number(clip.getAttribute('x')) + Number(clip.getAttribute('width')) / 2)) < 2;
  });
  check('centered table input paints SVG glyphs at the native content center', true);
  check('staged changes do not write authoritative source', await source() === initial);
  await screenshot('tables-staged-dark');
  await cell(2, 3).press('Control+Enter');
  await page.waitForFunction(() => window.editorAcceptance.store.getState().draft.content.source.includes('可视编辑'));
  const applied = await source();
  check('apply retains the selected cell and its column alignment', await page.getByRole('combobox', { name: '当前列对齐' }).inputValue() === 'center');
  const start = initial.indexOf('| 左对齐'), end = initial.indexOf('\n\n', start);
  check('table edit preserves all source before and after the table', applied.startsWith(initial.slice(0, start)) && applied.endsWith(initial.slice(end)));
  check('literal pipe is safely escaped', applied.includes('**可视编辑** \\| 🧩'));
  await page.locator('.markdown-preview-body td strong').filter({ hasText: '可视编辑' }).waitFor();
  check('preview renders applied Markdown', await page.locator('.markdown-preview-body td').filter({ hasText: '完成' }).count() > 0);
  await screenshot('tables-applied-dark');
  await button('关闭表格编辑').click(); await button('撤销编辑').click();
  check('one undo restores the entire original table and source', await source() === initial);
  await button('重做编辑').click(); check('one redo restores the complete applied table', await source() === applied);
  await button('撤销编辑').click();
  await button('可视表格').click();
  await cell(1, 1).fill('保留的面板草稿');
  await page.evaluate(async () => { await window.editorAcceptance.store.getState().closeNote(); });
  check('navigation does not discard unapplied cells', await cell(1, 1).inputValue() === '保留的面板草稿' && await source() === initial);
  await button('阅读预览').click();
  check('reading preview disables table mutation', await button('应用到正文').isDisabled() && await cell(1, 1).getAttribute('readonly') !== null);
  await button('源码').click();
  check('mode switch retains unapplied cells', await cell(1, 1).inputValue() === '保留的面板草稿');
  await button('关闭表格编辑').click();
  check('close requires explicit draft discard', await button('继续编辑').isVisible());
  await button('继续编辑').click();
  // A genuine tool invocation goes through the typed service and mounted
  // adapter. The stale visual draft stays visible and cannot overwrite it.
  const operation = await page.evaluate(async () => {
    const { store, mcp } = window.editorAcceptance, session = store.getState().session, source = session.draft.content.source;
    const args = { projectId: null, noteId: session.noteId, sessionId: session.sessionId, localVersion: session.localVersion, expectedRevision: session.baseRevision,
      operationId: crypto.randomUUID(), plan: { source, tableFrom: source.indexOf('| 左对齐'), actions: [{ kind: 'set_cell', row: 1, column: 2, value: '99' }] } };
    const invoke = id => mcp.handle({ jsonrpc: '2.0', id, method: 'tools/call', params: { name: 'markdown_table_v1', arguments: args } });
    const first = await invoke('table-first'), again = await invoke('table-again');
    const query = await mcp.handle({ jsonrpc: '2.0', id: 'table-query', method: 'tools/call', params: { name: 'operations_get', arguments: { projectId: null, operationId: args.operationId } } });
    return { first: first.result.structuredContent, again: again.result.structuredContent, query: query.result.structuredContent };
  });
  check('MCP returns verifiable draft receipt', operation.first.state === 'draft_applied' && operation.query.state === 'draft_applied');
  assert.deepEqual(operation.first, operation.again); check('same operationId is idempotent', true);
  check('external edit invalidates visual snapshot without discarding its draft', await button('应用到正文').isDisabled() && await cell(1, 1).inputValue() === '保留的面板草稿');
  await screenshot('tables-conflict-dark');
  await button('放弃修改并重新载入').click();
  check('explicit reload reads the real tool edit', await cell(1, 3).inputValue() === '99');
  // Keep real keyboard and focus checks in the compatible input path as well.
  await page.evaluate(async () => { document.documentElement.dataset.theme = 'light'; await window.editorAcceptance.settings.getState().change({ inputMode: 'compatible' }); });
  await button('即时编辑').click();
  await cell(1, 1).fill('兼容输入表格');
  await cell(1, 1).press('Tab');
  check('table keyboard navigation works with compatible body input', await cell(1, 2).evaluate(node => node === document.activeElement));
  await screenshot('tables-compatible-light');
  await cell(1, 2).press('Control+Enter');
  check('compatible mode writes through the same source transaction', (await source()).includes('兼容输入表格'));
  for (const width of [760, 560]) {
    await page.setViewportSize({ width, height: 850 });
    check(`table panel stays inside viewport at ${width}px`, await page.locator('.markdown-table-editor').evaluate(node => node.getBoundingClientRect().right <= innerWidth + 1));
    await screenshot(`tables-light-${width}`);
  }
  await page.setViewportSize({ width: 1280, height: 850 });
  await cell(1, 1).focus(); await button('删除行').click();
  check('delete row updates visible structure', await cell(1, 1).count() === 0);
  await button('放弃修改并重新载入').click();
  await cell(1, 2).focus(); await button('删除列').click();
  check('delete column updates visible structure', await cell(0, 3).count() === 0);
  await button('放弃修改并重新载入').click();
  const beforeDelete = await source();
  await button('删除表格').click(); check('delete table is staged before application', await source() === beforeDelete);
  await button('应用到正文').click(); check('delete table removes only its selected source', !(await source()).includes('| 左对齐') && (await source()).includes('未知扩展'));
  await button('关闭表格编辑').click(); await button('撤销编辑').click();
  check('deleted table can be restored with one undo', await source() === beforeDelete);
  // Leave the fixture ready for subsequent appearance suites.
  await button('撤销编辑').click(); await button('撤销编辑').click();
  check('table suite restores the untouched fixture', await source() === initial);
  await page.evaluate(async () => { document.documentElement.dataset.theme = 'dark'; await window.editorAcceptance.settings.getState().change({ inputMode: 'standard' }); });
  await button('分栏').click();
}
