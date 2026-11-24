import { checkMarkdownTableChart } from './check-markdown-table-chart.mjs';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';
import assert from 'node:assert/strict';

// Shared browser/WebView acceptance. Operates solely on the caller's verified
// synthetic identity; never opens a database, real application or user file.
export async function checkMarkdownTables(page, check, screenshot) {
  if (process.argv.includes('--complex-tables-only')) {
    await (await import('./check-markdown-complex-tables.mjs')).checkComplexTables(page, check, screenshot);
    return;
  }
  if (process.argv.includes('--table-cell-only')) {
    await (await import('./check-markdown-table-cell.mjs')).checkTableCell(page, check, screenshot);
    return;
  }
  if (process.argv.includes('--table-cell-baseline')) {
    await (await import('./check-markdown-table-cell-baseline.mjs')).checkTableCellBaseline(page, check, screenshot);
    return;
  }
  const button = name => page.getByRole('button', { name, exact: true });
  const cell = (row, column) => page.getByRole('textbox', { name: row ? `第${row}行 第${column}列` : `表头 第${column}列`, exact: true });
  const source = () => page.evaluate(() => window.editorAcceptance.store.getState().draft.content.source);
  const initial = await source();
  await selectMarkdownDisplay(page, '分栏');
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
  await page.waitForFunction(() => getComputedStyle(document.querySelector('input[aria-label="第2行 第3列"]')).textAlign === 'center');
  await cell(2, 3).blur();
  const painted = await cell(2, 3).screenshot();
  await cell(2, 3).evaluate(node => { node.style.webkitTextFillColor = 'transparent'; });
  const blank = await cell(2, 3).screenshot();
  await cell(2, 3).evaluate(node => { node.style.webkitTextFillColor = ''; });
  const center = await page.evaluate(async ({ painted, blank }) => {
    const decode = async bytes => { const img = new Image(); img.src = 'data:image/png;base64,' + bytes; await img.decode(); const canvas = document.createElement('canvas'); canvas.width = img.width; canvas.height = img.height; const ctx = canvas.getContext('2d'); ctx.drawImage(img, 0, 0); return { data: ctx.getImageData(0, 0, canvas.width, canvas.height).data, width: canvas.width }; };
    const a = await decode(painted), b = await decode(blank);
    let left = a.width, right = -1;
    for (let i = 0; i < a.data.length; i += 4) if (Math.max(...[0, 1, 2].map(c => Math.abs(a.data[i + c] - b.data[i + c]))) > 10) { const x = (i / 4) % a.width; left = Math.min(left, x); right = Math.max(right, x); }
    return { left, right, width: a.width };
  }, { painted: painted.toString('base64'), blank: blank.toString('base64') });
  check('centered table input has real glyph pixels at the native content center', center.right > center.left && Math.abs((center.left + center.right + 1) / 2 - center.width / 2) < 2);
  check('staged changes do not write authoritative source', await source() === initial);
  await screenshot('tables-staged-dark');
  await cell(2, 3).press('Control+Enter');
  await page.waitForFunction(() => window.editorAcceptance.store.getState().draft.content.source.includes('可视编辑'));
  const applied = await source();
  check('literal pipe is safely escaped', applied.includes('**可视编辑** \\| 🧩'));
  check('apply retains the selected cell and its column alignment', await page.getByRole('combobox', { name: '当前列对齐' }).inputValue() === 'center');
  const start = initial.indexOf('| 左对齐'), end = initial.indexOf('\n\n', start);
  check('table edit preserves all source before and after the table', applied.startsWith(initial.slice(0, start)) && applied.endsWith(initial.slice(end)));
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
  await selectMarkdownDisplay(page, '阅读预览');
  check('reading preview disables table mutation', await button('应用到正文').isDisabled() && await cell(1, 1).getAttribute('readonly') !== null);
  await selectMarkdownDisplay(page, '源码');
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
  await selectMarkdownDisplay(page, '即时编辑');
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
  await selectMarkdownDisplay(page, '分栏');
  await checkMarkdownTableChart(page, check, screenshot, source);
}
