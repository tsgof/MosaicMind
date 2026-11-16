import { cherryWorkbenchEntry } from './cherry-workbench-fixture.mjs';
// Synthetic, memory-only editor acceptance. Never launches the installed app or opens a real DB.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { createServer } from 'vite';

const out = path.resolve('docs/audit/front-matter-' + Date.now());
fs.mkdirSync(out, { recursive: true });
const runtime = process.env.MOSAICMIND_BROWSER_NODE_MODULES;
const require = createRequire(runtime ? path.resolve(runtime, '__cherry_browser__.cjs') : import.meta.url);
const { chromium } = require('playwright');
const fixture = "---\ntitle: Markdown 元数据\npurpose: 很长的中文元数据字段需要在窄屏完整换行。很长的中文元数据字段需要在窄屏完整换行。很长的中文元数据字段需要在窄屏完整换行。很长的中文元数据字段需要在窄屏完整换行。很长的中文元数据字段需要在窄屏完整换行。很长的中文元数据字段需要在窄屏完整换行。很长的中文元数据字段需要在窄屏完整换行。很长的中文元数据字段需要在窄屏完整换行。很长的中文元数据字段需要在窄屏完整换行。很长的中文元数据字段需要在窄屏完整换行。\ntags: [test, markdown, editor]\nupdated: 2026-11-05!!#d8b4fe 文字!!\n---\n\n# 正文标题\n\n正文 **加粗**\n";
const entry = cherryWorkbenchEntry(fixture);
fs.writeFileSync(path.join(out, 'editor.tsx'), entry);
fs.writeFileSync(path.join(out, 'index.html'), '<!doctype html><html data-theme="dark"><meta charset="utf-8"><link rel="icon" href="data:,"><title>Isolated Cherry editor acceptance</title><div id="root"></div><script type="module" src="./editor.tsx"></script><style>html,body{margin:0;width:100%;height:100%;overflow:hidden}#root{display:flex;width:100%;height:100dvh}</style></html>');
const server = await createServer({ optimizeDeps: { entries: [path.join(out, 'index.html')] }, server: { host: '127.0.0.1', port: 19880, strictPort: true, hmr: false, watch: { ignored: ['**/src-tauri/**', '**/docs/audit/**'] } } });
await server.listen();
// Finish the initial dependency scan before attaching the browser to this entry.
const optimizer = server.environments.client.depsOptimizer;
await optimizer?.scanProcessing;
await Promise.all(Object.values(optimizer?.metadata.discovered ?? {}).map(info => info.processing));
const executable = process.env.MOSAICMIND_EDGE ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const profile = path.join(out, 'browser-profile');
const child = spawn(executable, ['--headless=new', '--disable-gpu', '--disable-extensions', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank'], { windowsHide: true, stdio: 'ignore' });
const identity = () => JSON.parse(execFileSync('powershell', ['-NoProfile', '-Command', `Get-CimInstance Win32_Process -Filter "ProcessId = ${child.pid}" | Select-Object ProcessId,ExecutablePath,CreationDate,CommandLine | ConvertTo-Json`], { encoding: 'utf8' }));
let browser, processInfo;
const errors = [], checks = [];
try {
  processInfo = identity();
  assert.equal(path.normalize(processInfo.ExecutablePath).toLowerCase(), path.normalize(executable).toLowerCase());
  assert.ok(processInfo.CommandLine.includes(profile)); assert.ok(processInfo.CreationDate);
  fs.writeFileSync(path.join(out, 'browser-identity.json'), JSON.stringify(processInfo, null, 2));
  const activePort = path.join(profile, 'DevToolsActivePort');
  for (let i = 0; i < 150 && !fs.existsSync(activePort); i++) await new Promise(resolve => setTimeout(resolve, 100));
  assert.ok(fs.existsSync(activePort));
  const port = Number(fs.readFileSync(activePort, 'utf8').split('\n')[0]);
  browser = await chromium.connectOverCDP('http://127.0.0.1:' + port);
  const page = browser.contexts()[0].pages()[0];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('dialog', dialog => { errors.push('Unexpected dialog: ' + dialog.message()); void dialog.dismiss(); });
  if (process.argv.includes('--negative-control')) {
    await page.route('**/src/editor/liveFrontMatter.ts', async route => {
      const response = await route.fetch(), original = await response.text();
      assert.ok(original.includes('if (!matter?.closed || active || clip.from > matter.to) return [];'));
      await route.fulfill({ response, body: original.replace('if (!matter?.closed || active || clip.from > matter.to) return [];', 'if (true) return [];') });
    });
  }
  await page.setViewportSize({ width: 1100, height: 850 });
  await page.goto('http://127.0.0.1:19880/' + path.relative(process.cwd(), path.join(out, 'index.html')).split(path.sep).join('/'));
  await page.getByRole('textbox', { name: '笔记正文' }).waitFor();
  const check = (name, value) => { assert.ok(value, name); checks.push(name); };
  const screenshot = name => page.screenshot({ path: path.join(out, name + '.png') });
  const source = () => page.evaluate(() => window.editorAcceptance.store.getState().draft.content.source);
  await page.evaluate(async () => window.editorAcceptance.settings.getState().change({ codeLineNumbers: true }));
  await page.locator('.markdown-metadata').waitFor();
  check('preview hides delimiters, code framing and line numbers', await page.locator('.markdown-metadata').evaluate(node => !node.textContent.includes('---') && !node.querySelector('pre,code,.preview-line-numbers')));
  check('metadata is literal and remains complete', await page.locator('.markdown-metadata-body').evaluate(node => node.textContent.includes('2026-11-05!!#d8b4fe 文字!!') && node.textContent.includes('tags: [test, markdown, editor]')));
  await screenshot('split-dark');
  await page.getByRole('button', { name: '即时编辑', exact: true }).click();
  for (const inputMode of ['standard', 'compatible']) {
    await page.evaluate(async inputMode => {
      await window.editorAcceptance.settings.getState().change({ inputMode });
      const view = window.editorAcceptance.view();
      view.dispatch({ selection: { anchor: view.state.doc.length } });
    }, inputMode);
    await page.locator('.cm-live-metadata-start').waitFor();
    check(inputMode + ' live mode hides both delimiters', !(await page.locator('.cm-content').textContent()).includes('---'));
    check(inputMode + ' metadata is not styled as a Markdown heading', await page.locator('.cm-live-metadata').filter({ hasText: 'title:' }).evaluate(node => [...node.querySelectorAll('span')].every(span => getComputedStyle(span).fontWeight === getComputedStyle(node).fontWeight && getComputedStyle(span).color === getComputedStyle(node).color)));
    for (const theme of ['dark', 'light']) {
      await page.evaluate(theme => document.documentElement.dataset.theme = theme, theme);
      await screenshot('live-' + inputMode + '-' + theme);
    }
    // A real pointer click must reveal the metadata as one editable native block.
    await page.locator('.cm-live-metadata').filter({ hasText: 'title:' }).click();
    await page.waitForFunction(() => !document.querySelector('.cm-live-metadata-start'));
    const editor = inputMode === 'compatible' ? page.locator('textarea.markdown-native-input') : page.locator('.cm-content');
    check(inputMode + ' entering metadata reveals opening and closing syntax', inputMode === 'compatible' ? (await editor.inputValue()).split('---').length === 3 : (await editor.textContent()).split('---').length === 3);
    await screenshot('editing-' + inputMode);
    await page.evaluate(() => { const view = window.editorAcceptance.view(); view.dispatch({ selection: { anchor: view.state.doc.toString().indexOf('Markdown') } }); });
    await editor.press('X');
    await page.waitForFunction(() => window.editorAcceptance.store.getState().draft.content.source.includes('XMarkdown'));
    check(inputMode + ' edit uses the authoritative source', (await source()) === fixture.replace('Markdown', 'XMarkdown'));
    await editor.press('Control+z');
    await page.waitForFunction(source => window.editorAcceptance.store.getState().draft.content.source === source, fixture);
    check(inputMode + ' undo restores the exact original', (await source()) === fixture);
    await page.evaluate(() => { const view = window.editorAcceptance.view(); view.dispatch({ selection: { anchor: view.state.doc.length } }); });
    await page.locator('.cm-live-metadata-start').waitFor();
    if (await page.getByRole('button', { name: '收起文档目录', exact: true }).isVisible()) await page.getByRole('button', { name: '收起文档目录', exact: true }).click();
    await page.setViewportSize({ width: 560, height: 850 });
    await screenshot('narrow-' + inputMode);
    check(inputMode + ' long metadata wraps inside the viewport', await page.locator('.cm-live-metadata').filter({ hasText: 'purpose:' }).evaluate(node => node.scrollWidth <= node.clientWidth + 2));
    await page.setViewportSize({ width: 1100, height: 850 });
  }
  await page.getByRole('button', { name: '阅读预览', exact: true }).click();
  await page.setViewportSize({ width: 560, height: 850 });
  await screenshot('reading-narrow-light');
  check('reading metadata wraps without a horizontal scrollbar', await page.locator('.markdown-metadata-body').evaluate(node => node.scrollWidth <= node.clientWidth + 2));
  check('all mode switches preserve the exact source', (await source()) === fixture);
  const templates = [];
  check('browser has no errors', errors.length === 0);
  fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ checks, errors, templates }, null, 2));
  console.log(`${checks.length} browser checks passed; screenshots: ${out}`);
} catch (error) {
  const state = browser ? await browser.contexts()[0].pages()[0].evaluate(() => ({ text: document.body.innerText, source: window.editorAcceptance?.store.getState().draft.content.source, alerts: [...document.querySelectorAll('[role="alert"]')].map(node => node.textContent) })).catch(() => null) : null;
  fs.writeFileSync(path.join(out, 'failure.json'), JSON.stringify({ error: String(error.stack ?? error), checks, errors, state }, null, 2));
  if (browser) await browser.contexts()[0].pages()[0].screenshot({ path: path.join(out, 'failure.png') }).catch(() => {});
  throw error;
} finally {
  // Verify the same isolated process identity again before ending only that browser.
  try {
    const current = identity();
    if (processInfo && current?.ProcessId === processInfo.ProcessId && current.ExecutablePath === processInfo.ExecutablePath && current.CreationDate === processInfo.CreationDate && current.CommandLine.includes(profile)) {
      if (browser) { const session = await browser.contexts()[0].newCDPSession(browser.contexts()[0].pages()[0]); await session.send('Browser.close').catch(() => {}); }
      else child.kill();
    }
  } finally { await browser?.close().catch(() => {}); await server.close(); }
}
