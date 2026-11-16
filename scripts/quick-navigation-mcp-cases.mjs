import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { Client } from '../tooling/mcp/node_modules/@modelcontextprotocol/sdk/dist/esm/client/index.js';
import { StdioClientTransport } from '../tooling/mcp/node_modules/@modelcontextprotocol/sdk/dist/esm/client/stdio.js';

export async function checkNavigationMcp(page, manifest, check) {
  const button = name => page.getByRole('button', { name, exact: true });
  await button('AI 与外部连接').click();
  if (await button('启用本地 MCP 连接').count()) await button('启用本地 MCP 连接').click();
  const config = JSON.parse(await page.getByRole('textbox', { name: '通用 stdio 配置（本次实例有效）' }).inputValue());
  check('SDK bridge points to verified synthetic EXE', config.command.toLowerCase() === manifest.executable.toLowerCase() && config.args[0] === '--mcp-stdio');
  const transport = new StdioClientTransport({ ...config, stderr: 'pipe' });
  const client = new Client({ name: 'Synthetic quick navigation SDK', version: '1' });
  let bridge;
  const identity = () => JSON.parse(execFileSync('powershell', ['-NoProfile', '-Command', `Get-Process -Id ${Number(transport.pid)} | Select-Object Id,Path,@{n='startedAt';e={$_.StartTime.ToString('o')}} | ConvertTo-Json`], { encoding: 'utf8' }));
  try {
    await client.connect(transport); bridge = identity();
    check('SDK child PID/EXE/StartTime verified', bridge.Id === transport.pid && bridge.Path.toLowerCase() === manifest.executable.toLowerCase() && !!bridge.startedAt);
    fs.writeFileSync(path.join(manifest.out, 'sdk-bridge-identity.json'), JSON.stringify(bridge, null, 2));
    const tools = await client.listTools();
    check('real pipe discovers independent schema within transport budget', tools.tools.some(t => t.name === 'markdown_navigation_v1') && Buffer.byteLength(JSON.stringify(tools)) < 1024 * 1024);
    const call = async args => (await client.callTool({ name: 'markdown_navigation_v1', arguments: args })).structuredContent;
    const denied = await call({ action: 'query' });
    check('ungranted SDK query discloses no navigation metadata', denied.error.code === 'permission_denied' && denied.entries.length === 0 && denied.bookmarks.length === 0);
    await page.getByRole('checkbox', { name: '可创建、打开、局部编辑和保存', exact: true }).check();
    await page.getByRole('checkbox', { name: '允许读取当前未保存草稿（独立授权）', exact: true }).check();
    await button('授权此连接').click(); await page.getByRole('dialog', { name: 'AI 与外部连接' }).press('Escape');
    const query = await call({ action: 'query' });
    check('authorized SDK query returns current snapshot and actual paragraph', query.state === 'ok' && query.entries[1].text === '持久化目标 🧩。');
    const create = { action: 'create', snapshot: query.snapshot, operationId: crypto.randomUUID(), id: crypto.randomUUID(), entryId: query.entries[1].id, label: 'SDK 书签' };
    const first = await call(create);
    check('SDK bookmark commits through native transaction', first.state === 'committed' && first.receipt.id === create.id && first.receipt.anchor.snapshot.sourceHash === query.snapshot.sourceHash);
    assert.deepEqual((await call(create)).receipt, first.receipt); check('duplicate SDK request returns original durable receipt', true);
    const bad = await call({ ...create, label: '篡改参数' }); check('SDK rejects operation-ID reuse', bad.error.code === 'idempotency_conflict');
    await button('查看书签').click();
    await page.getByRole('button', { name: '定位书签：SDK 书签' }).waitFor(); check('SDK bookmark updates production UI immediately', true);
    const locate = await call({ action: 'locate', snapshot: query.snapshot, entryId: query.entries[1].id });
    const body = page.locator('.markdown-native-input');
    check('SDK locate reaches real source selection', locate.state === 'located' && await body.evaluate(n => n.value.slice(n.selectionStart).split('\n')[0]) === '持久化目标 🧩。');
    const conflict = await call({ action: 'delete', snapshot: query.snapshot, operationId: crypto.randomUUID(), id: create.id, expectedVersion: 9 });
    check('SDK rejects bookmark CAS conflict', conflict.error.code === 'conflict');
    const removed = await call({ action: 'delete', snapshot: query.snapshot, operationId: crypto.randomUUID(), id: create.id, expectedVersion: 1 });
    check('SDK removal commits original identity', removed.state === 'committed' && removed.receipt.id === create.id && removed.receipt.deleted);
    await page.getByRole('navigation', { name: '文档左侧快速导航' }).getByText('暂无书签').waitFor();
    await page.screenshot({ path: path.join(manifest.out, 'desktop-sdk-sync.png') });
    fs.writeFileSync(path.join(manifest.out, 'sdk-results.json'), JSON.stringify({ query, first, conflict, removed }, null, 2));
  } finally {
    if (bridge) assert.deepEqual(identity(), bridge, 'Bridge identity is unchanged before closing the owned SDK child');
    await client.close();
  }
}
