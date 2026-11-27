import { openPageEditorOptions } from './page-appearance-controls.mjs';
import { startImageWidthDrag } from './check-markdown-image-width-drag.mjs';
import { waitForSavedMarkdown } from './wait-for-saved-markdown.mjs';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';
// Production WebView2 + native resource picker + real SDK/stdio/named pipe.
// Only the verified independent appId and synthetic files/storage may be used.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { execFile, execFileSync } from 'node:child_process';
import { Client } from '../tooling/mcp/node_modules/@modelcontextprotocol/sdk/dist/esm/client/index.js';
import { StdioClientTransport } from '../tooling/mcp/node_modules/@modelcontextprotocol/sdk/dist/esm/client/stdio.js';
const manifest = path.resolve(process.argv[2]);
const m = JSON.parse(fs.readFileSync(manifest, 'utf8').replace(/^\uFEFF/u, ''));
assert.match(m.appId, /^com\.mosaicmind\.releasesmoke\.appearance\d+$/u);
const require = createRequire(path.resolve('docs/audit/browser-runtime/node_modules/runtime.cjs'));
const { chromium } = require('playwright');
const browser = await chromium.connectOverCDP('http://127.0.0.1:' + m.port);
const page = browser.contexts()[0].pages().find(p => p.url().includes('tauri.localhost'));
page.setDefaultTimeout(20000);
const checks = [], errors = [];
const check = (name, value) => { assert.ok(value, name); checks.push(name); };
const button = name => page.getByRole('button', { name, exact: true });
const shot = name => page.screenshot({ path: path.join(m.out, 'images-' + name + '.png') });
page.on('pageerror', e => errors.push(e.message));
page.on('console', e => { if (e.type() === 'error') errors.push(e.text()); });
let client;
try {
  const proc = JSON.parse(execFileSync('powershell', ['-NoProfile', '-Command', `Get-Process -Id ${Number(m.pid)} | Select-Object Id,Path,@{n='startedAt';e={$_.StartTime.ToString('o')}} | ConvertTo-Json`], { encoding: 'utf8' }));
  const identity = await page.evaluate(() => window.__TAURI_INTERNALS__.invoke('draft_recovery_environment', {}));
  check('PID, EXE, StartTime, appId and synthetic storage verified before writes', proc.Id === m.pid && proc.Path.toLowerCase() === m.executable.toLowerCase()
    && Date.parse(proc.startedAt) === Date.parse(m.startedAt) && identity.appId === m.appId && identity.pid === m.pid
    && identity.database.toLowerCase() === path.join(process.env.APPDATA, m.appId, 'mosaicmind.db').toLowerCase());
  fs.writeFileSync(path.join(m.out, 'verified-identity.json'), JSON.stringify({ ...proc, ...identity }, null, 2));
  const scripts = await page.evaluate(() => Array.from(document.scripts).map(script => script.src));
  const html = fs.readFileSync('dist/index.html', 'utf8');
  check('Release serves the current production bundle', scripts.some(src => src && html.includes(new URL(src).pathname)));
  fs.writeFileSync(path.join(m.out, 'bundle-identity.json'), JSON.stringify({ scripts, html, matches: true }, null, 2));
  const connection = page.getByRole('dialog', { name: 'AI 与外部连接' });
  if (await connection.count()) await connection.press('Escape');
  if (!await page.locator('.cm-editor').count()) {
    if (await page.locator('.note-list-item').count()) await page.locator('.note-list-item').first().click();
    else await page.locator('[aria-label="新建笔记"]').click();
  }
  await page.locator('.cm-editor').waitFor();
  const body = page.locator('textarea.markdown-native-input');
  const img = page.locator('.markdown-preview-body .managed-resource-image img').first();
  if (['images-replace', 'images-crop'].includes(process.argv[3]) || fs.existsSync(path.join(m.out, 'replacement-expected.md'))) {
    const { checkNativeImageReplacement } = await import('./check-markdown-image-replacement-desktop.mjs');
    await checkNativeImageReplacement({ page, body, button, check, shot, manifest, out: m.out, crop: process.argv[3] === 'images-crop' || path.basename(m.out).includes('-crop-'), restart: process.argv[3] === 'restart' });
  } else if (process.argv[3] === 'restart') {
    await body.waitFor();
    check('restart restores exact saved source including image identity and size', await body.inputValue() === fs.readFileSync(path.join(m.out, 'images-expected-source.md'), 'utf8'));
    await img.waitFor(); await img.evaluate(n => n.decode());
    if (fs.existsSync(path.join(m.out, 'manifest-images-decoration.json'))) {
      check('restart reauthorizes the same image and restores rounded corners', await img.evaluate(n => n.naturalWidth === 640 && n.naturalHeight === 320 && getComputedStyle(n).borderRadius === '15px'));
    } else check('restart reauthorizes and decodes the real managed image with persisted dimensions', await img.evaluate(n => n.naturalWidth === 640 && n.naturalHeight === 320 && n.getBoundingClientRect().width === 200 && n.getBoundingClientRect().height === 100));
    await shot('restart');
  } else {
    await selectMarkdownDisplay(page, '源码'); await openPageEditorOptions(page);
    await page.getByRole('combobox', { name: '正文输入方式' }).selectOption('compatible'); await button('页面与阅读').click();
    await body.fill('图片桌面验收\n\n受管原图，尺寸可撤销。\n\n'); await body.focus(); await body.press('Control+End');
    const bytes = await page.evaluate(() => {
      const c = document.createElement('canvas'); c.width = 640; c.height = 320; const x = c.getContext('2d');
      for (let a = 0; a < 640; a += 20) for (let b = 0; b < 320; b += 20) { x.fillStyle = (a + b) % 40 ? '#ec7d43' : '#2873ab'; x.fillRect(a, b, 20, 20); }
      return c.toDataURL().split(',')[1];
    });
    const fixture = path.join(m.out, 'image-synthetic.png'); fs.writeFileSync(fixture, Buffer.from(bytes, 'base64'));
    const picker = new Promise((resolve, reject) => execFile('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', 'scripts/appearance-native-picker.ps1', '-Manifest', manifest, '-Image', fixture], { windowsHide: true }, (error, stdout, stderr) => error ? reject(Error(stderr || stdout || error.message)) : resolve()));
    void picker.catch(() => {}); await button('插入当前文档资源').click(); await picker;
    await page.getByRole('dialog', { name: '插入文档图片与附件' }).waitFor(); await button('确认准备资源').click(); await button('插入就绪项到当前光标').click();
    await page.getByRole('dialog', { name: '插入文档图片与附件' }).waitFor({ state: 'hidden' });
    check('real Windows picker and explicit preparation inserted a managed reference', fs.existsSync(fixture + '.picker.json') && (await body.inputValue()).includes('mosaicmind-resource:'));
    const original = await body.inputValue(); fs.writeFileSync(path.join(m.out, 'images-original-source.md'), original);
    await selectMarkdownDisplay(page, '分栏'); await img.waitFor(); await img.evaluate(n => n.decode());
    check('production native reader decodes the exact authorized 640x320 PNG', await img.evaluate(n => n.naturalWidth === 640 && n.naturalHeight === 320 && n.src.startsWith('blob:')));
    const viewerTrigger = page.getByRole('button', { name: /^查看图片：/u }).first();
    const viewer = page.getByRole('dialog', { name: '查看图片', exact: true });
    await viewerTrigger.press('Enter');
    const enlarged = viewer.locator('.viewer-canvas img');
    await enlarged.waitFor(); await enlarged.evaluate(node => node.decode());
    await viewer.getByRole('button', { name: '向右旋转', exact: true }).click();
    await page.waitForFunction(() => Math.abs(new DOMMatrixReadOnly(getComputedStyle(document.querySelector('.viewer-canvas img')).transform).b - 1) < .02);
    check('native authorization opens the real managed image in Viewer.js and rotates 90 degrees', await enlarged.evaluate(node => node.naturalWidth === 640));
    await shot('viewer-native');
    await page.keyboard.press('Escape');
    await viewer.waitFor({ state: 'detached' });
    check('native image viewer restores focus without changing the body', await viewerTrigger.evaluate(node => node === document.activeElement) && await body.inputValue() === original);
    await shot('original'); await button('调整图片').first().click();
    const width = page.getByRole('spinbutton', { name: '图片宽度' });
    await width.fill('240'); await page.getByRole('combobox', { name: '图片对齐' }).selectOption('center');
    check('staged image adjustment leaves authoritative body untouched', await body.inputValue() === original);
    await shot('staged'); await width.press('Control+Enter');
    await page.waitForFunction(() => document.querySelector('.markdown-preview-body img')?.getBoundingClientRect().width === 240);
    const applied = await body.inputValue();
    check('native pixels use 240x120 with original aspect ratio', await img.evaluate(n => n.getBoundingClientRect().height === 120));
    check('source retains original image text inside explicit presentation wrapper', applied.includes('width="240px" align="center"') && applied.includes(original.slice(original.indexOf('!['))));
    await shot('applied'); await button('关闭图片调整').click(); await button('撤销编辑').click();
    check('native one undo restores the exact original source', await body.inputValue() === original);
    await button('重做编辑').click(); check('native redo restores the adjustment', await body.inputValue() === applied);
    const noteId = await waitForSavedMarkdown(page, applied); check('exact source is durable by native SQLite readback', true);
    await button('AI 与外部连接').click(); if (await button('启用本地 MCP 连接').count()) await button('启用本地 MCP 连接').click();
    const config = JSON.parse(await page.getByRole('textbox', { name: '通用 stdio 配置（本次实例有效）' }).inputValue());
    check('stdio bridge uses only the verified synthetic EXE', config.command.toLowerCase() === m.executable.toLowerCase() && config.args[0] === '--mcp-stdio');
    client = new Client({ name: 'Synthetic image adjustment SDK', version: '1' }); await client.connect(new StdioClientTransport({ ...config, stderr: 'pipe' }));
    const tools = await client.listTools();
    check('real SDK discovers independent image query/edit tools within 1MiB', ['markdown_images_v1', 'markdown_image_v1'].every(name => tools.tools.some(t => t.name === name)) && Buffer.byteLength(JSON.stringify(tools)) < 1024 * 1024);
    const call = async (name, args) => (await client.callTool({ name, arguments: args })).structuredContent;
    const denied = await call('markdown_images_v1', { projectId: null, noteId, sessionId: crypto.randomUUID(), localVersion: 0, expectedRevision: 1 });
    check('ungranted query discloses no image metadata', denied.result.error.code === 'permission_denied' && denied.images.length === 0);
    await page.getByRole('checkbox', { name: '可创建、打开、局部编辑和保存', exact: true }).check();
    await page.getByRole('checkbox', { name: '允许读取当前未保存草稿（独立授权）', exact: true }).check(); await button('授权此连接').click(); await connection.press('Escape');
    const state = await call('notes_state', { projectId: null, noteId });
    const fixed = { projectId: null, noteId, sessionId: state.sessionId, localVersion: state.localVersion, expectedRevision: state.revision };
    const query = await call('markdown_images_v1', fixed);
    check('real SDK query reports current resource identity and size', query.images.length === 1 && query.images[0].presentation.width === '240px' && query.images[0].presentation.align === 'center');
    const args = { ...fixed, operationId: crypto.randomUUID(), plan: { source: applied, imageFrom: query.images[0].imageFrom, action: { kind: 'set', presentation: { width: '180px', align: 'right' } } } };
    const first = await call('markdown_image_v1', args); check('real SDK updates the mounted production editor', first.state === 'draft_applied');
    assert.deepEqual(await call('markdown_image_v1', args), first); check('SDK duplicate returns the original receipt', true);
    check('SDK task query/retry does not replay a completed edit', (await call('operations_get', { projectId: null, operationId: args.operationId })).state === 'draft_applied' && (await call('operations_retry', { projectId: null, operationId: args.operationId })).state === 'draft_applied');
    await page.waitForFunction(() => document.querySelector('.markdown-preview-body img')?.getBoundingClientRect().width === 180);
    check('SDK width visibly changes real native image pixels', await img.evaluate(n => n.getBoundingClientRect().height === 90)); await shot('sdk-applied');
    await button('撤销编辑').click(); check('SDK edit is one undo', await body.inputValue() === applied);
    check('SDK stale source/version cannot overwrite the draft', (await call('markdown_image_v1', { ...args, operationId: crypto.randomUUID() })).state === 'conflict');
    await button('调整图片').first().click(); await width.fill('200');
    await page.evaluate(() => window.__TAURI_INTERNALS__.invoke('plugin:window|close', { label: 'main' }));
    await page.getByRole('alert').filter({ hasText: '图片有待应用修改' }).waitFor();
    check('normal window close keeps staged size and synthetic window alive', await width.inputValue() === '200'); await shot('close-protected');
    await button('放弃图片修改并重新载入').click(); await button('关闭图片调整').click();
    await img.waitFor(); await img.evaluate(n => n.decode());
    await startImageWidthDrag(page, -20); // Centered image moves each edge by half the scale delta.
    check('native drag displays 200x100 before touching source', await img.evaluate(n => n.getBoundingClientRect().width === 200 && n.getBoundingClientRect().height === 100) && await body.inputValue() === applied);
    await shot('width-drag'); await page.mouse.up();
    const dragged = applied.replace('width="240px" align="center"', 'width="200px" align="center"');
    check('native release changes only width and preserves center alignment', await body.inputValue() === dragged);
    await button('撤销编辑').click(); check('native drag is one undo', await body.inputValue() === applied);
    await button('重做编辑').click(); check('redo restores the exact dragged Markdown', await body.inputValue() === dragged);
    await waitForSavedMarkdown(page, dragged); check('drag result is durable by native SQLite readback', true);
    let expected = dragged;
    if (process.argv[3] === 'images-decoration') {
      const { checkNativeImageDecoration } = await import('./check-native-image-decoration.mjs');
      expected = await checkNativeImageDecoration({ page, body, check, shot, button, client, noteId });
    }
    fs.writeFileSync(path.join(m.out, 'images-expected-source.md'), expected); await client.close(); client = undefined;
  }
  check('desktop console has no errors', errors.length === 0);
  fs.writeFileSync(path.join(m.out, 'images-' + (process.argv[3] === 'restart' ? 'restart' : 'desktop') + '-results.json'), JSON.stringify({ checks, errors }, null, 2));
  console.log(`${checks.length} native image checks passed: ${m.out}`);
} catch (error) {
  fs.writeFileSync(path.join(m.out, 'images-desktop-failure.json'), JSON.stringify({ error: String(error.stack ?? error), checks, errors }, null, 2));
  await shot('failure').catch(() => {}); throw error;
} finally { await client?.close().catch(() => {}); await browser.close(); }
