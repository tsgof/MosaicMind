// Real SDK -> stdio bridge EXE -> named pipe -> renderer handler. Synthetic app only.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { Client } from '../tooling/mcp/node_modules/@modelcontextprotocol/sdk/dist/esm/client/index.js';
import { StdioClientTransport } from '../tooling/mcp/node_modules/@modelcontextprotocol/sdk/dist/esm/client/stdio.js';
const m = JSON.parse(fs.readFileSync(process.argv[2], 'utf8').replace(/^\uFEFF/, ''));
assert.match(m.appId, /^com\.mosaicmind\.releasesmoke\.appearance\d+$/);
const require = createRequire(path.resolve('docs/audit/browser-runtime/node_modules/runtime.cjs'));
const { chromium } = require('playwright');
const browser = await chromium.connectOverCDP('http://127.0.0.1:' + m.port);
const page = browser.contexts()[0].pages().find(p => p.url().includes('tauri.localhost'));
const checks = [], errors = [];
const check = (name, value) => { checks.push({ name, passed: !!value }); assert.ok(value, name); };
page.on('pageerror', e => errors.push(e.message));
page.on('console', e => { if (e.type() === 'error') errors.push(e.text()); });
let client;
try {
  const proc = JSON.parse(execFileSync('powershell', ['-NoProfile', '-Command', `Get-Process -Id ${Number(m.pid)} | Select-Object Id,Path,@{n='startedAt';e={$_.StartTime.ToString('o')}} | ConvertTo-Json`], { encoding: 'utf8' }));
  const id = await page.evaluate(() => window.__TAURI_INTERNALS__.invoke('draft_recovery_environment', {}));
  check('PID, EXE, StartTime, appId and synthetic storage match', proc.Id === m.pid && proc.Path.toLowerCase() === m.executable.toLowerCase()
    && Date.parse(proc.startedAt) === Date.parse(m.startedAt) && id.appId === m.appId && id.pid === m.pid
    && id.database.toLowerCase() === path.join(process.env.APPDATA, m.appId, 'mosaicmind.db').toLowerCase());
  if (!await page.getByRole('dialog', { name: 'AI 与外部连接', exact: true }).count()) await page.getByRole('button', { name: 'AI 与外部连接', exact: true }).click();
  const enable = page.getByRole('button', { name: '启用本地 MCP 连接', exact: true });
  if (await enable.count()) await enable.click();
  const config = JSON.parse(await page.getByRole('textbox', { name: '通用 stdio 配置（本次实例有效）', exact: true }).inputValue());
  check('bridge configuration points to this exact isolated executable', config.command.toLowerCase() === m.executable.toLowerCase() && config.args[0] === '--mcp-stdio');
  client = new Client({ name: 'Synthetic reading enhancement SDK client', version: '1' });
  const transport = new StdioClientTransport({ ...config, stderr: 'pipe' });
  let stderr = ''; transport.stderr?.on('data', data => stderr += data);
  await client.connect(transport);
  const list = await client.listTools();
  fs.writeFileSync(path.join(m.out, 'mcp-descriptors.json'), JSON.stringify(list, null, 2));
  check('SDK discovers new v2 and frozen v1 tools', ['markdown_reading_enhancement_v2', 'markdown_reading_plate_v1', 'markdown_text_halo_v1', 'markdown_backdrop_v1'].every(name => list.tools.some(t => t.name === name)));
  const call = async (name, args) => (await client.callTool({ name, arguments: args })).structuredContent;
  check('note scope alone does not authorize appearance', (await call('markdown_reading_enhancement_v2', { action: 'get' })).error?.code === 'permission_denied');
  await page.getByRole('checkbox', { name: /独立允许读取和修改本窗口 Markdown 背景/ }).check();
  await page.getByRole('button', { name: '授权此连接', exact: true }).click();
  const get = () => call('markdown_reading_enhancement_v2', { action: 'get' });
  const change = async patch => { const { snapshot } = await get(); return { action: 'change', operationId: crypto.randomUUID(), sessionId: snapshot.sessionId, expectedVersion: snapshot.version, patch }; };
  let snapshot = (await get()).snapshot;
  check('new query reports the mode actually rendered', snapshot.value.enhancement.mode === await page.locator('.markdown-panes').getAttribute('data-reading-enhancement'));
  const command = await change({ kind: 'halo', values: { tone: 'dark', radius: 9, opacity: 65 } });
  const retainedMode = snapshot.value.enhancement.mode;
  const applied = await call('markdown_reading_enhancement_v2', command);
  check('parameter-only command retains the selected mode', applied.state === 'applied' && applied.snapshot.value.enhancement.mode === retainedMode && applied.snapshot.value.halo.radius === 9);
  check('same operation returns the identical original receipt', JSON.stringify(applied) === JSON.stringify(await call('markdown_reading_enhancement_v2', command)));
  check('same ID with changed parameters is rejected', (await call('markdown_reading_enhancement_v2', { ...command, patch: { kind: 'mode', mode: 'off' } })).error?.code === 'idempotency_conflict');
  check('stale expectedVersion conflicts', (await call('markdown_reading_enhancement_v2', { ...command, operationId: crypto.randomUUID() })).error?.code === 'conflict');
  await call('markdown_reading_enhancement_v2', await change({ kind: 'mode', mode: 'plate' }));
  check('explicit v2 switch paints only the plate', await page.locator('.markdown-panes').evaluate(n => n.dataset.readingEnhancement === 'plate' && n.hasAttribute('data-reading-plate') && !n.hasAttribute('data-text-halo') && !n.querySelector('.markdown-local-background-blur')));
  snapshot = (await get()).snapshot;
  await call('markdown_text_halo_v1', { action: 'change', operationId: crypto.randomUUID(), sessionId: snapshot.sessionId, expectedVersion: snapshot.version, patch: { tone: 'light', opacity: 75 } });
  check('legacy explicit enable switches through the exclusive domain rule', await page.locator('.markdown-panes').evaluate(n => n.dataset.readingEnhancement === 'halo' && n.hasAttribute('data-text-halo') && !n.hasAttribute('data-reading-plate') && !n.querySelector('.markdown-local-background-blur')));
  await page.getByRole('button', { name: '关闭面板', exact: true }).click();
  await page.getByRole('button', { name: '文字颜色', exact: true }).click();
  await page.getByRole('tab', { name: '背景', exact: true }).click();
  check('MCP state appears in the same real UI controls', await page.getByRole('combobox', { name: '阅读增强', exact: true }).inputValue() === 'halo'
    && await page.getByRole('combobox', { name: '柔光范围', exact: true }).count() === 0
    && await page.getByRole('slider', { name: '柔光范围', exact: true }).inputValue() === '9');
  await page.screenshot({ path: path.join(m.out, 'mcp-ui-consistency.png') });
  await page.keyboard.press('Escape');
  await call('markdown_reading_enhancement_v2', await change({ kind: 'mode', mode: 'blur' }));
  await page.getByRole('button', { name: 'AI 与外部连接', exact: true }).click();
  await page.getByRole('button', { name: '撤销授权', exact: true }).click();
  check('revocation immediately withholds mode and parameters', (await get()).snapshot === null);
  await client.close(); client = null;
  await page.getByRole('button', { name: '停止连接并撤销授权', exact: true }).click();
  await page.getByRole('button', { name: '关闭面板', exact: true }).click();
  check('no browser errors during real transport verification', errors.length === 0);
  fs.writeFileSync(path.join(m.out, 'mcp-stderr.log'), stderr);
} finally {
  fs.writeFileSync(path.join(m.out, 'mcp-results.json'), JSON.stringify({ checks, errors }, null, 2));
  await client?.close(); await browser.close();
}
console.log(JSON.stringify({ passed: checks.length, errors: errors.length }));
