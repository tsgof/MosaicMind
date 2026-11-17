// Real SDK -> independent same-EXE bridge -> named pipe -> shared renderer handler.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { Client } from '../tooling/mcp/node_modules/@modelcontextprotocol/sdk/dist/esm/client/index.js';
import { StdioClientTransport } from '../tooling/mcp/node_modules/@modelcontextprotocol/sdk/dist/esm/client/stdio.js';
import { glassDesktopContext } from './glass-desktop-context.mjs';
const { m, page, browser } = await glassDesktopContext(process.argv[2]);
const checks = [], errors = [];
const check = (name, value) => { assert.ok(value, name); checks.push(name); };
page.on('pageerror', e => errors.push(e.message)); page.on('console', e => { if (e.type() === 'error') errors.push(e.text()); });
const button = name => page.getByRole('button', { name, exact: true });
let client;
try {
  await button('AI 与外部连接').click();
  const enable = button('启用本地 MCP 连接'); if (await enable.count()) await enable.click();
  const config = JSON.parse(await page.getByRole('textbox', { name: '通用 stdio 配置（本次实例有效）' }).inputValue());
  check('stdio bridge is this exact isolated EXE', config.command.toLowerCase() === m.executable.toLowerCase() && config.args[0] === '--mcp-stdio');
  client = new Client({ name: 'Synthetic adaptive glass SDK client', version: '1' });
  await client.connect(new StdioClientTransport({ ...config, stderr: 'pipe' }));
  const descriptors = await client.listTools(); fs.writeFileSync(path.join(m.out, 'mcp-descriptors.json'), JSON.stringify(descriptors, null, 2));
  check('SDK discovers v3 alongside frozen old tools', ['markdown_reading_enhancement_v3', 'markdown_reading_enhancement_v2', 'markdown_reading_plate_v1', 'markdown_text_halo_v1'].every(name => descriptors.tools.some(t => t.name === name)));
  const call = async (name, args) => (await client.callTool({ name, arguments: args })).structuredContent;
  const get = () => call('markdown_reading_enhancement_v3', { action: 'get' });
  check('note authorization does not grant window appearance', (await get()).error?.code === 'permission_denied');
  check('clarity tool also requires independent background permission', (await call('markdown_glass_clarity_v1', { action: 'get' })).error?.code === 'permission_denied');
  await page.getByRole('checkbox', { name: /独立允许读取和修改本窗口 Markdown 背景/ }).check(); await button('授权此连接').click();
  const command = async (mode, action = 'change') => { const s = (await get()).snapshot;
    return { action, sessionId: s.sessionId, expectedVersion: s.version, operationId: crypto.randomUUID(), ...(action === 'change' ? { patch: { kind: 'mode', mode } } : {}) }; };
  const before = await get();
  check('v3 returns the real active glass mode without exposing image or filename', before.snapshot.value.enhancement.mode === 'glass' && !JSON.stringify(before).includes('data:image') && !JSON.stringify(before).includes('authorized-original'));
  for (const name of ['markdown_reading_enhancement_v2', 'markdown_reading_plate_v1', 'markdown_text_halo_v1']) {
    const legacy = await call(name, { action: 'get' }); check(`${name} returns existing conflict instead of false off state`, legacy.snapshot === null && legacy.error.code === 'conflict');
  }
  const args = await command('off'), off = await call('markdown_reading_enhancement_v3', args);
  check('v3 change updates the live editor', off.state === 'applied' && await page.locator('.markdown-adaptive-glass').count() === 0);
  check('same operation returns original receipt', JSON.stringify(await call('markdown_reading_enhancement_v3', args)) === JSON.stringify(off));
  check('same ID changed payload fails', (await call('markdown_reading_enhancement_v3', { ...args, patch: { kind: 'mode', mode: 'glass' } })).error.code === 'idempotency_conflict');
  check('stale expectedVersion fails', (await call('markdown_reading_enhancement_v3', { ...args, operationId: crypto.randomUUID() })).error.code === 'conflict');
  const on = await call('markdown_reading_enhancement_v3', await command('glass'));
  await page.waitForFunction(() => document.querySelector('.markdown-adaptive-glass')?.dataset.status === 'adaptive');
  check('v3 glass returns saved state and paints exclusively', on.snapshot.persistence === 'saved' && await page.locator('.markdown-panes').evaluate(n => n.dataset.readingEnhancement === 'glass' && !n.dataset.readingPlate && !n.dataset.textHalo && !n.parentElement.querySelector('.markdown-local-background-blur')));
  await button('关闭面板').click(); await button('文字颜色').click(); await page.getByRole('tab', { name: '背景', exact: true }).click();
  check('real UI selector matches external MCP result', await page.getByRole('combobox', { name: '阅读增强' }).inputValue() === 'glass');
  await page.screenshot({ path: path.join(m.out, 'mcp-ui-glass.png') }); await page.keyboard.press('Escape');
  const clarityGet = () => call('markdown_glass_clarity_v1', { action: 'get' });
  const s = (await clarityGet()).snapshot;
  const clarityArgs = { action: 'change', sessionId: s.sessionId, expectedVersion: s.version, operationId: crypto.randomUUID(), patch: { clarity: 75 } };
  const clarityResult = await call('markdown_glass_clarity_v1', clarityArgs);
  check('external SDK saves clarity and keeps its original receipt', clarityResult.snapshot.persistence === 'saved' && clarityResult.snapshot.value.clarity === 75 && JSON.stringify(await call('markdown_glass_clarity_v1', clarityArgs)) === JSON.stringify(clarityResult));
  await button('文字颜色').click(); await page.getByRole('tab', { name: '背景', exact: true }).click();
  check('external clarity change synchronizes the actual UI slider', await page.getByRole('slider', { name: '玻璃清晰度', exact: true }).inputValue() === '75');
  await page.screenshot({ path: path.join(m.out, 'mcp-ui-clarity.png') }); await page.keyboard.press('Escape');
  await button('AI 与外部连接').click(); await button('撤销授权').click();
  check('revocation immediately withholds mode and parameters', (await get()).snapshot === null);
  check('revocation also withholds clarity', (await clarityGet()).snapshot === null);
  await client.close(); client = null; await button('停止连接并撤销授权').click(); await button('关闭面板').click();
  check('SDK/desktop console errors = 0', errors.length === 0); console.log(`${checks.length} SDK checks passed`);
} finally { fs.writeFileSync(path.join(m.out, 'mcp-results.json'), JSON.stringify({ checks, errors }, null, 2)); await client?.close(); await browser.close(); }
