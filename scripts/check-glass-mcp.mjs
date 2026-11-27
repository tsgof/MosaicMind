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
const grainOnly = process.argv.includes('--grain-only');
let client;
try {
  if (grainOnly && !await page.locator('.markdown-document').count()) await page.locator('.note-list-item').first().click();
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
  const preset = 'markdown_reading_preset_v1';
  const presetGet = () => call(preset, { action: 'get' });
  check('SDK discovers the separately versioned reading preset', descriptors.tools.some(tool => tool.name === preset));
  check('preset requires independent background permission', (await presetGet()).error?.code === 'permission_denied');
  check('note authorization does not grant window appearance', (await get()).error?.code === 'permission_denied');
  check('clarity tool also requires independent background permission', (await call('markdown_glass_clarity_v1', { action: 'get' })).error?.code === 'permission_denied');
  const material = 'markdown_reading_enhancement_v5';
  const materialGet = () => call(material, { action: 'get' });
  check('SDK discovers v5 and requires background permission', descriptors.tools.some(tool => tool.name === material) && (await materialGet()).error?.code === 'permission_denied');
  await page.getByRole('checkbox', { name: /独立允许读取和修改本窗口 Markdown 背景/ }).check(); await button('授权此连接').click();
  const grainCases = async () => {
    const materialChange = async patch => {
      const { sessionId, version } = (await materialGet()).snapshot;
      return call(material, { action: 'change', patch, operationId: crypto.randomUUID(), sessionId, expectedVersion: version });
    };
    check('SDK enables grain', (await materialChange({ kind: 'mode', mode: 'grain' })).snapshot?.value.enhancement.mode === 'grain');
    check('v3 cannot project grain as an older mode', (await get()).error?.code === 'conflict');
    check('SDK saves 15×15', (await materialChange({ kind: 'grain', kernel: 15 })).snapshot?.persistence === 'saved');
    check('v4 rejects an unrepresentable kernel', (await call('markdown_reading_enhancement_v4', { action: 'get' })).error?.code === 'conflict');
    await page.waitForFunction(() => document.querySelector('.markdown-adaptive-glass')?.dataset.kernel === '15');
    check('SDK grain paints a local bitmap', await page.locator('.markdown-grain-bitmap:visible').first().evaluate(node => node.style.backgroundImage.startsWith('url("data:image/png')));
    await button('页面与阅读').click();
    check('appearance controls reflect SDK grain changes', await page.getByRole('combobox', { name: '阅读增强' }).inputValue() === 'grain'
      && await page.getByRole('slider', { name: '颗粒大小' }).inputValue() === '15');
    await page.screenshot({ path: path.join(m.out, 'mcp-ui-grain.png') }); await page.keyboard.press('Escape');
    if (!grainOnly) check('SDK switches back to glass', (await materialChange({ kind: 'mode', mode: 'glass' })).snapshot?.value.enhancement.mode === 'glass');
  };
  if (grainOnly) {
    const { snapshot } = await presetGet();
    if (snapshot.value.canRestore) await call(preset, { action: 'reset', sessionId: snapshot.sessionId, expectedVersion: snapshot.version, operationId: crypto.randomUUID() });
    await button('关闭面板').click(); await grainCases();
    await button('AI 与外部连接').click(); await button('撤销授权').click();
    check('revocation withholds v4 material', (await materialGet()).snapshot === null);
    await client.close(); client = null; await button('停止连接并撤销授权').click(); await button('关闭面板').click();
    check('SDK/desktop console errors = 0', errors.length === 0);
    console.log(`${checks.length} grain SDK checks passed`);
  } else {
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
  await button('关闭面板').click(); await button('页面与阅读').click();
  check('real UI selector matches external MCP result', await page.getByRole('combobox', { name: '阅读增强' }).inputValue() === 'glass');
  await page.screenshot({ path: path.join(m.out, 'mcp-ui-glass.png') }); await page.keyboard.press('Escape');
  const clarityGet = () => call('markdown_glass_clarity_v1', { action: 'get' });
  const s = (await clarityGet()).snapshot;
  const clarityArgs = { action: 'change', sessionId: s.sessionId, expectedVersion: s.version, operationId: crypto.randomUUID(), patch: { clarity: 75 } };
  const clarityResult = await call('markdown_glass_clarity_v1', clarityArgs);
  check('external SDK saves clarity and keeps its original receipt', clarityResult.snapshot.persistence === 'saved' && clarityResult.snapshot.value.clarity === 75 && JSON.stringify(await call('markdown_glass_clarity_v1', clarityArgs)) === JSON.stringify(clarityResult));
  await button('页面与阅读').click();
  check('external clarity change synchronizes the actual UI slider', await page.getByRole('slider', { name: '玻璃清晰度', exact: true }).inputValue() === '75');
  await page.screenshot({ path: path.join(m.out, 'mcp-ui-clarity.png') }); await page.keyboard.press('Escape');
  const presetArgs = (snapshot, action) => ({ action, sessionId: snapshot.sessionId, expectedVersion: snapshot.version, operationId: crypto.randomUUID() });
  const apply = { ...presetArgs((await presetGet()).snapshot, 'change'), patch: { preset: 'light' } };
  const applied = await call(preset, apply);
  check('MCP preset saves and returns its original receipt', applied.snapshot.persistence === 'saved' && applied.snapshot.value.preset === 'light' && JSON.stringify(await call(preset, apply)) === JSON.stringify(applied));
  await page.locator('.markdown-document[data-backdrop="color"]').waitFor();
  await button('页面与阅读').click();
  check('MCP preset updates mounted renderer and enables restore', await button('恢复原设置').isVisible());
  await page.screenshot({ path: path.join(m.out, 'mcp-ui-reading-preset.png') }); await page.keyboard.press('Escape');
  const restored = await call(preset, presetArgs(applied.snapshot, 'reset'));
  await page.locator('.markdown-document[data-backdrop="image"][data-reading-enhancement="glass"]').waitFor();
  check('MCP restore recovers original glass and does not expose image data', restored.snapshot.persistence === 'saved' && !restored.snapshot.value.canRestore && !JSON.stringify(restored).includes('authorized-original'));
  await grainCases();
  await button('AI 与外部连接').click(); await button('撤销授权').click();
  check('revocation immediately withholds mode and parameters', (await get()).snapshot === null);
  check('revocation also withholds clarity', (await clarityGet()).snapshot === null);
  check('revocation withholds v4 material', (await materialGet()).snapshot === null);
  await client.close(); client = null; await button('停止连接并撤销授权').click(); await button('关闭面板').click();
  check('SDK/desktop console errors = 0', errors.length === 0); console.log(`${checks.length} SDK checks passed`);
  }
} finally { fs.writeFileSync(path.join(m.out, grainOnly ? 'grain-mcp-results.json' : 'mcp-results.json'), JSON.stringify({ checks, errors }, null, 2)); await client?.close(); await browser.close(); }
