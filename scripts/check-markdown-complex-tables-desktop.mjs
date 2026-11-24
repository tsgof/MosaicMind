import { openPageEditorOptions } from './page-appearance-controls.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { Client } from '../tooling/mcp/node_modules/@modelcontextprotocol/sdk/dist/esm/client/index.js';
import { StdioClientTransport } from '../tooling/mcp/node_modules/@modelcontextprotocol/sdk/dist/esm/client/stdio.js';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';
import { waitForSavedMarkdown } from './wait-for-saved-markdown.mjs';

const fixture = '| A | B | C |\n| --- | --- | --- |\n| Anchor | Hidden | Last |\n| Below | Other | End |';
export async function checkNativeComplexTables(page, { restart, check, shot, out }) {
  if (!(await page.locator('.cm-editor').count())) {
    if (await page.locator('.note-list-item').count()) await page.locator('.note-list-item').first().click();
    else if (!restart) await page.locator('[aria-label="新建笔记"]').click();
  }
  await page.locator('.cm-editor').waitFor();
  const body = page.locator('textarea.markdown-native-input');
  const source = () => page.locator('.markdown-source .cm-content').evaluate(node => node.cmTile.root.view.state.doc.toString());
  const table = page.locator('.markdown-preview-body .preview-table').first();
  const button = name => page.getByRole('button', { name, exact: true });
  const spans = table.locator('td[rowspan="2"][colspan="2"]');
  if (!restart) {
    await selectMarkdownDisplay(page, '源码');
    await openPageEditorOptions(page);
    await page.getByRole('combobox', { name: '正文输入方式' }).selectOption('compatible');
    await button('页面与阅读').click();
    await body.fill(fixture);
  }
  await selectMarkdownDisplay(page, '分栏');
  if (restart) {
    await spans.waitFor();
    check('restart preserves the layout and all raw data', (await source()).startsWith(fixture + '\n<!-- mosaicmind:table-layout '));
    await shot('complex-restart');
    await button('行列操作').click();
    await spans.click();
    await button('拆分单元格').click();
    await table.getByRole('cell', { name: 'Hidden', exact: true }).waitFor();
    check('split after restart recovers original grid', await source() === fixture);
    await button('撤销编辑').click();
    await spans.waitFor();
    check('one undo brings the merge back', (await source()).startsWith(fixture + '\n<!-- mosaicmind:table-layout '));
    const stale = (await source()).replace('Anchor', 'Updated');
    await selectMarkdownDisplay(page, '源码');
    await page.locator('.markdown-source .cm-content').evaluate(node => {
      const view = node.cmTile.root.view;
      const from = view.state.doc.toString().indexOf('Anchor');
      view.dispatch({ changes: { from, to: from + 'Anchor'.length, insert: 'Updated' } });
    });
    await selectMarkdownDisplay(page, '分栏');
    await table.getByText('合并布局未应用', { exact: false }).waitFor();
    await button('行列操作').click();
    await button('重新绑定合并布局').click();
    check('rebind preview leaves source unchanged and shows the current anchor', await source() === stale &&
      (await page.getByRole('group', { name: '核对旧合并范围' }).textContent()).includes('Updated'));
    await shot('complex-rebind-review');
    await button('确认重新绑定').click();
    await spans.waitFor();
    const rebound = await source();
    await waitForSavedMarkdown(page, rebound);
    check('rebind preserves edited source data and persists the repaired layout', rebound.startsWith(fixture.replace('Anchor', 'Updated') + '\n<!--'));
    return;
  }
  await table.getByRole('cell', { name: 'Anchor', exact: true }).waitFor();
  await button('行列操作').click();
  await table.getByRole('cell', { name: 'Anchor', exact: true }).click();
  await button('设为选区起点').click();
  await table.getByRole('cell', { name: 'Other', exact: true }).click();
  await button('合并单元格').click();
  check('data is untouched before explicit merge confirmation', await source() === fixture);
  await button('确认合并').click();
  await spans.waitFor();
  const merged = await source();
  check('merge preserves all source grid values', merged.startsWith(fixture + '\n<!-- mosaicmind:table-layout '));
  await button('撤销编辑').click();
  await table.getByRole('cell', { name: 'Hidden', exact: true }).waitFor();
  check('one undo restores exact source', await source() === fixture);
  await button('重做编辑').click();
  await spans.waitFor();
  const noteId = await waitForSavedMarkdown(page, merged);
  check('SQLite persists the exact layout and data', await source() === merged);
  await shot('complex-persisted');
  await checkSdk(page, { check, noteId, merged, out, source, spans, button });
}

async function checkSdk(page, { check, noteId, merged, out, source, spans, button }) {
  await button('AI 与外部连接').click();
  const enable = button('启用本地 MCP 连接');
  if (await enable.count()) await enable.click();
  const config = JSON.parse(await page.getByRole('textbox', { name: '通用 stdio 配置（本次实例有效）' }).inputValue());
  const manifest = JSON.parse(fs.readFileSync(path.join(out, 'manifest-complex-tables.json'), 'utf8').replace(/^\uFEFF/u, ''));
  check('SDK bridge uses the exact synthetic executable', config.command.toLowerCase() === manifest.executable.toLowerCase() && config.args[0] === '--mcp-stdio');
  const client = new Client({ name: 'Complex table synthetic SDK', version: '1' });
  try {
    await client.connect(new StdioClientTransport({ ...config, stderr: 'pipe' }));
    const { tools } = await client.listTools();
    const queryTool = 'markdown_complex_tables_v1', editTool = 'markdown_complex_table_edit_v1';
    check('real SDK discovers complex query and edit', [queryTool, editTool].every(name => tools.some(tool => tool.name === name)));
    const call = async (name, args) => (await client.callTool({ name, arguments: args })).structuredContent;
    const dummy = { projectId: null, noteId, sessionId: crypto.randomUUID(), localVersion: 0, expectedRevision: 1 };
    const denied = await call(queryTool, dummy);
    check('ungranted query discloses no layout', denied.result.error.code === 'permission_denied' && denied.tables.length === 0);
    await page.getByRole('checkbox', { name: '可创建、打开、局部编辑和保存', exact: true }).check();
    await page.getByRole('checkbox', { name: '允许读取当前未保存草稿（独立授权）', exact: true }).check();
    await button('授权此连接').click();
    await page.getByRole('dialog', { name: 'AI 与外部连接' }).press('Escape');
    const state = await call('notes_state', { projectId: null, noteId });
    const fixed = { projectId: null, noteId, sessionId: state.sessionId, localVersion: state.localVersion, expectedRevision: state.revision };
    const query = await call(queryTool, fixed);
    check('real SDK resolves the persisted exact span', query.tables.length === 1 && query.tables[0].layout === 'merged' && query.tables[0].ranges[0].bottom === 2);
    const args = { ...fixed, operationId: crypto.randomUUID(), source: merged, tableFrom: query.tables[0].tableFrom, action: { kind: 'split', row: 1, column: 0 } };
    const receipt = await call(editTool, args);
    await spans.waitFor({ state: 'detached' });
    check('real SDK split updates the mounted WebView and keeps every value', receipt.state === 'draft_applied' && await source() === fixture);
    assert.deepEqual(await call(editTool, args), receipt);
    check('real SDK replays original receipt, not a second write', (await call(editTool, { ...args, operationId: crypto.randomUUID() })).state === 'conflict');
    await button('撤销编辑').click();
    await spans.waitFor();
    await waitForSavedMarkdown(page, merged);
    check('one undo of SDK split restores the persisted layout', await source() === merged);
  } finally { await client.close(); }
}
