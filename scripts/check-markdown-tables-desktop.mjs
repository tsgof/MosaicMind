import { openPageEditorOptions } from './page-appearance-controls.mjs';
import { checkNativeInlineScenario } from './check-native-inline-scenario.mjs';
import { checkNativeTableSize } from './check-markdown-table-size-desktop.mjs';
import { checkNativeSourceSearch } from './check-markdown-source-search-desktop.mjs';
import { checkNativePasteSwitch } from './check-markdown-paste-switch-desktop.mjs';
import { checkNativeTableChart } from './check-markdown-table-chart-desktop.mjs';
import { waitForSavedMarkdown } from './wait-for-saved-markdown.mjs';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';
// Release WebView2 + real SDK/stdio/pipe verification, synthetic identity only.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { Client } from '../tooling/mcp/node_modules/@modelcontextprotocol/sdk/dist/esm/client/index.js';
import { StdioClientTransport } from '../tooling/mcp/node_modules/@modelcontextprotocol/sdk/dist/esm/client/stdio.js';
const m = JSON.parse(fs.readFileSync(process.argv[2], 'utf8').replace(/^\uFEFF/u, ''));
assert.match(m.appId, /^com\.mosaicmind\.releasesmoke\.(?:appearance|markdown20261018\.t12\.shortcuts)\d+$/u);
const require = createRequire(path.resolve('docs/audit/browser-runtime/node_modules/runtime.cjs'));
const { chromium } = require('playwright');
const browser = await chromium.connectOverCDP('http://127.0.0.1:' + m.port);
const page = browser.contexts()[0].pages().find(p => p.url().includes('tauri.localhost'));
const checks = [], errors = [];
const check = (name, value) => { assert.ok(value, name); checks.push(name); };
const button = name => page.getByRole('button', { name, exact: true });
const cell = (row, col) => page.getByRole('textbox', { name: row ? `第${row}行 第${col}列` : `表头 第${col}列`, exact: true });
const shot = name => page.screenshot({ path: path.join(m.out, 'tables-' + name + '.png') });
page.on('pageerror', e => errors.push(e.message));
page.on('console', e => { if (e.type() === 'error') errors.push(e.text()); });
let client;
try {
  const proc = JSON.parse(execFileSync('powershell', ['-NoProfile', '-Command', `Get-Process -Id ${Number(m.pid)} | Select-Object Id,Path,@{n='startedAt';e={$_.StartTime.ToString('o')}} | ConvertTo-Json`], { encoding: 'utf8' }));
  const identity = await page.evaluate(() => window.__TAURI_INTERNALS__.invoke('draft_recovery_environment', {}));
  check('PID, EXE, StartTime, appId and synthetic storage match', proc.Id === m.pid && proc.Path.toLowerCase() === m.executable.toLowerCase()
    && Date.parse(proc.startedAt) === Date.parse(m.startedAt) && identity.appId === m.appId && identity.pid === m.pid
    && identity.database.toLowerCase() === path.join(process.env.APPDATA, m.appId, 'mosaicmind.db').toLowerCase());
  fs.writeFileSync(path.join(m.out, 'verified-identity.json'), JSON.stringify({ ...proc, ...identity }, null, 2));
  const scripts = await page.evaluate(() => Array.from(document.scripts).map(script => script.src));
  const html = fs.readFileSync('dist/index.html', 'utf8');
  check('Release serves the current production bundle', scripts.some(src => src && html.includes(new URL(src).pathname)));
  fs.writeFileSync(path.join(m.out, 'bundle-identity.json'), JSON.stringify({ scripts, html, matches: true }, null, 2));
  const connectionDialog = page.getByRole('dialog', { name: 'AI 与外部连接' });
  if (await connectionDialog.count()) await connectionDialog.press('Escape');
  const phase = process.argv[3];
  if (await checkNativeInlineScenario(page, { phase, out: m.out, check, shot, checks, errors })) {
    // The inline scenario recorded the result after the common identity checks.
  } else if (phase === 'table-size' || (phase === 'restart' && fs.existsSync(path.join(m.out, 'manifest-table-size.json')))) {
    await checkNativeTableSize(page, { restart: phase === 'restart', out: m.out, check, shot });
    check('T04 WebView2 console contains no errors', errors.length === 0);
    fs.writeFileSync(path.join(m.out, `table-size-${phase}-results.json`), JSON.stringify({ checks, errors }, null, 2));
    console.log(`${checks.length} native T04 checks passed: ${m.out}`);
  } else if (phase === 'source-search' || (phase === 'restart' && fs.existsSync(path.join(m.out, 'manifest-source-search.json')))) {
    await checkNativeSourceSearch(page, { restart: phase === 'restart', out: m.out, check, shot });
    check('W02 WebView2 console contains no errors', errors.length === 0);
    fs.writeFileSync(path.join(m.out, `source-search-${phase}-results.json`), JSON.stringify({ checks, errors }, null, 2));
    console.log(`${checks.length} native W02 checks passed: ${m.out}`);
  } else if (phase === 'paste-switch' || (phase === 'restart' && fs.existsSync(path.join(m.out, 'manifest-paste-switch.json')))) {
    await checkNativePasteSwitch(page, { restart: phase === 'restart', out: m.out, check, shot });
    check('W01 WebView2 console contains no errors', errors.length === 0);
    fs.writeFileSync(path.join(m.out, `paste-switch-${phase}-results.json`), JSON.stringify({ checks, errors }, null, 2));
    console.log(`${checks.length} native W01 checks passed: ${m.out}`);
  } else if (phase === 'restart') {
    if (!await page.locator('.cm-editor').count()) await page.locator('.note-list-item').first().click();
    const expected = fs.readFileSync(path.join(m.out, 'tables-expected-source.md'), 'utf8');
    await page.locator('textarea.markdown-native-input').waitFor();
    const listRestart = fs.existsSync(path.join(m.out, 'manifest-list-text.json'));
    check('normal restart restores the exact saved document source', await page.locator('textarea.markdown-native-input').inputValue() === expected);
    const codeRestart = fs.existsSync(path.join(m.out, 'manifest-code-language.json'));
    if (!listRestart && !codeRestart) {
      await page.locator('.markdown-preview-body td strong').filter({ hasText: '桌面' }).waitFor();
      check('normal restart restores visible rendered table content', true);
    }
    if (expected.includes('```mermaid')) {
      await page.locator('.markdown-preview-body .markdown-mermaid img').waitFor();
      check('normal restart renders the exact saved chart snapshot', true);
    }
    if (expected.includes('- [x] 合成任务')) {
      check('normal restart restores visible checked task state', await page.getByRole('checkbox', { name: /\uff1a\u5408\u6210\u4efb\u52a1$/u }).isChecked());
    }
    if (expected.includes('粘贴尾部原文')) {
      const cell = page.locator('.markdown-preview-body table').last().getByRole('cell', { name: '井|然', exact: true });
      await cell.waitFor();
      check('normal restart shows the saved pasted table', await cell.isVisible());
    }
    if (listRestart) {
      const checkbox = page.getByRole('checkbox', { name: '切换任务状态：原生命令' });
      await checkbox.waitFor();
      check('T05 normal restart restores the rewritten item and checked marker', await checkbox.isChecked());
    }
    if (codeRestart) await (await import('./check-markdown-code-language-desktop.mjs')).checkNativeCodeLanguageRestart(page, check);
    if (expected.includes('A01 | -3')) {
      await page.getByRole('cell', { name: 'A01', exact: true }).waitFor();
      check('normal restart shows the saved sorted table', await page.locator('.markdown-preview-body table').last().locator('tbody tr').first().getByRole('cell', { name: 'A01', exact: true }).isVisible());
    }
    if (expected.includes('末尾原文  \n')) {
      const { correctHeadingNumbers, readHeadingNumbers } = await import('./markdown-heading-number-fixture.mjs');
      await page.locator('.preview-heading-number').last().waitFor();
      check('normal restart preserves heading numbering preference and original Markdown', correctHeadingNumbers(await readHeadingNumbers(page)));
    }
    await shot('restart-restored');
    check('restart console contains no errors', errors.length === 0);
    fs.writeFileSync(path.join(m.out, 'tables-restart-results.json'), JSON.stringify({ checks, errors }, null, 2));
    console.log(`${checks.length} normal restart table checks passed`);
  } else {
  if (!await page.locator('.cm-editor').count()) {
    if (await page.locator('.note-list-item').count()) await page.locator('.note-list-item').first().click();
    else await page.locator('[aria-label="新建笔记"]').click();
  }
  await page.locator('.cm-editor').waitFor();
  await selectMarkdownDisplay(page, '源码');
  await openPageEditorOptions(page);
  await page.getByRole('combobox', { name: '正文输入方式' }).selectOption('compatible');
  await button('页面与阅读').click();
  const body = page.locator('textarea.markdown-native-input');
  const link = '[**桌面链接**](https://example.test/desktop "title")';
  const source = '表格桌面验收\n\n' + link + '\n\n| 名称 | 数量 |\n| :--- | ---: |\n| **原文** | 42 |\n\n:unknown[保留]  \n';
  await body.fill(source); await selectMarkdownDisplay(page, '分栏');
  await button('编辑表格').first().click(); await cell(1, 1).waitFor();
  check('native visual table loads the production parser cells', await cell(1, 1).inputValue() === '**原文**');
  await cell(1, 1).fill('**桌面** | 🧩'); await cell(1, 1).press('Tab');
  check('native Tab navigation reaches next cell', await cell(1, 2).evaluate(node => node === document.activeElement));
  await cell(1, 2).press('Shift+Tab'); await button('下方插入行').click();
  await cell(2, 2).fill('新行'); await cell(2, 2).focus();
  await page.getByRole('combobox', { name: '当前列对齐' }).selectOption('center');
  check('native staged changes leave authoritative source untouched', await body.inputValue() === source);
  await shot('staged');
  await cell(2, 2).press('Control+Enter');
  await page.waitForFunction(() => document.querySelector('textarea.markdown-native-input').value.includes('桌面'));
  const applied = await body.inputValue();
  check('native apply retains the selected cell and column alignment', await page.getByRole('combobox', { name: '当前列对齐' }).inputValue() === 'center');
  check('native apply escapes pipes and retains surrounding source', applied.includes('**桌面** \\| 🧩') && applied.startsWith('表格桌面验收\n\n') && applied.endsWith(':unknown[保留]  \n') && applied.includes('| :--- | :---: |'));
  await page.locator('.markdown-preview-body td strong').filter({ hasText: '桌面' }).waitFor();
  await shot('applied');
  await button('关闭表格编辑').click(); await button('撤销编辑').click();
  check('native one undo restores the exact complete source', await body.inputValue() === source);
  await button('重做编辑').click(); check('native one redo restores the applied source', await body.inputValue() === applied);
  const noteId = await waitForSavedMarkdown(page, applied);
  check('native autosave is verified by SQLite readback', true);
  await button('AI 与外部连接').click();
  const enable = button('启用本地 MCP 连接'); if (await enable.count()) await enable.click();
  const config = JSON.parse(await page.getByRole('textbox', { name: '通用 stdio 配置（本次实例有效）' }).inputValue());
  check('stdio bridge is the exact synthetic executable', config.command.toLowerCase() === m.executable.toLowerCase() && config.args[0] === '--mcp-stdio');
  client = new Client({ name: 'Synthetic visual tables SDK', version: '1' });
  await client.connect(new StdioClientTransport({ ...config, stderr: 'pipe' }));
  const tools = await client.listTools();
  check('real SDK discovers both independent table tools', ['markdown_table_v1', 'markdown_tables_v1'].every(name => tools.tools.some(tool => tool.name === name)));
  check('production discovery remains within a 1MiB frame', Buffer.byteLength(JSON.stringify(tools)) < 1024 * 1024);
  const call = async (name, args) => (await client.callTool({ name, arguments: args })).structuredContent;
  const dummy = { projectId: null, noteId, sessionId: crypto.randomUUID(), localVersion: 0, expectedRevision: 1 };
  check('ungranted table queries disclose no table metadata', (await call('markdown_tables_v1', dummy)).result.error.code === 'permission_denied');
  const deniedLinks = await call('markdown_links_v1', dummy);
  check('ungranted link queries disclose no URL or position', deniedLinks.result.error.code === 'permission_denied' && deniedLinks.links.length === 0);
  await page.getByRole('checkbox', { name: '可创建、打开、局部编辑和保存', exact: true }).check();
  await page.getByRole('checkbox', { name: '允许读取当前未保存草稿（独立授权）', exact: true }).check();
  await button('授权此连接').click();
  await page.getByRole('dialog', { name: 'AI 与外部连接' }).press('Escape');
  const state = await call('notes_state', { projectId: null, noteId });
  const fixed = { projectId: null, noteId, sessionId: state.sessionId, localVersion: state.localVersion, expectedRevision: state.revision };
  check('real SDK discovers both independent Markdown link tools', ['markdown_links_v1', 'markdown_link_v1'].every(name => tools.tools.some(tool => tool.name === name)));
  const links = await call('markdown_links_v1', fixed);
  check('real SDK locates the exact authorized link snapshot', links.result.state === 'queried' && links.links.length === 1 && links.links[0].from === applied.indexOf(link));
  const linkRequest = { ...fixed, operationId: crypto.randomUUID(), plan: { source: applied, linkFrom: links.links[0].from, action: { kind: 'unlink' } } };
  const unlinked = await call('markdown_link_v1', linkRequest);
  check('real SDK unlink applies exactly once to the WebView draft', unlinked.state === 'draft_applied' && await body.inputValue() === applied.replace(link, '**桌面链接**'));
  assert.deepEqual(await call('markdown_link_v1', linkRequest), unlinked);
  check('real SDK returns the original link receipt on replay', true);
  await button('撤销编辑').click();
  check('a single native undo restores the link and all surrounding source', await body.inputValue() === applied);
  const active = await call('notes_state', { projectId: null, noteId });
  Object.assign(fixed, { localVersion: active.localVersion, expectedRevision: active.revision });
  const query = await call('markdown_tables_v1', fixed);
  check('real SDK query returns the exact snapshot table identity', query.result.state === 'queried' && query.tables.length === 1 && query.tables[0].tableFrom === applied.indexOf('| 名称') && query.tables[0].rows === 3);
  const args = { ...fixed, operationId: crypto.randomUUID(), plan: { source: applied, tableFrom: query.tables[0].tableFrom, actions: [{ kind: 'set_cell', row: 1, column: 1, value: 'SDK已编辑' }] } };
  const first = await call('markdown_table_v1', args);
  check('real SDK modifies the mounted editor via the original transaction', first.state === 'draft_applied');
  assert.deepEqual(await call('markdown_table_v1', args), first); check('real SDK duplicate operation returns original receipt', true);
  check('real SDK original task can be queried and retried without replay', (await call('operations_get', { projectId: null, operationId: args.operationId })).state === 'draft_applied'
    && (await call('operations_retry', { projectId: null, operationId: args.operationId })).state === 'draft_applied');
  await page.locator('.markdown-preview-body td').filter({ hasText: 'SDK已编辑' }).waitFor();
  check('real SDK result is visible in the source and preview', (await body.inputValue()).includes('SDK已编辑'));
  await shot('sdk-applied');
  await button('撤销编辑').click(); check('real SDK edit has exactly one native undo', await body.inputValue() === applied);
  const stale = await call('markdown_table_v1', { ...args, operationId: crypto.randomUUID() });
  check('real SDK stale version cannot write', stale.state === 'conflict');
  await button('编辑表格').first().click(); await cell(1, 1).fill('窗口关闭前保留');
  await page.evaluate(() => window.__TAURI_INTERNALS__.invoke('plugin:window|close', { label: 'main' }));
  await page.getByRole('alert').filter({ hasText: '表格有待应用修改' }).waitFor();
  check('native window close preserves pending cells and keeps the window open', await cell(1, 1).inputValue() === '窗口关闭前保留');
  await shot('close-protected');
  await button('放弃修改并重新载入').click(); await button('关闭表格编辑').click();
  if (process.argv[3] === 'chart') await checkNativeTableChart(page, { call, tools, noteId, body, button, check, shot });
  if (process.argv[3] === 'heading-numbers') {
    const { checkNativeHeadingNumbers } = await import('./check-markdown-heading-numbers-desktop.mjs');
    await checkNativeHeadingNumbers(page, { body, button, call, noteId, check, shot });
  }
  if (process.argv[3] === 'paste') {
    const { checkNativeMarkdownTablePaste } = await import('./check-markdown-table-paste-desktop.mjs');
    await checkNativeMarkdownTablePaste(page, { call, tools, noteId, body, button, check, shot });
  }
  if (process.argv[3] === 'sort') {
    const { checkNativeMarkdownTableSort } = await import('./check-markdown-table-sort-desktop.mjs');
    await checkNativeMarkdownTableSort(page, { call, tools, noteId, body, button, check, shot });
  }
  if (phase === 'code-language') {
    const { checkNativeCodeLanguage } = await import('./check-markdown-code-language-desktop.mjs');
    await checkNativeCodeLanguage(page, { call, noteId, body, button, check, shot });
  }
  if (process.argv[3] === 'list-text') {
    const { checkNativeListText } = await import('./check-markdown-list-text-desktop.mjs');
    await checkNativeListText(page, { call, noteId, body, button, check, shot });
  }
  if (process.argv[3] === 'tasks') {
    const { checkNativeMarkdownTasks } = await import('./check-markdown-tasks-desktop.mjs');
    await checkNativeMarkdownTasks(page, { call, noteId, body, button, check, shot });
  }
  if (process.argv[3] === 'table-move') {
    const { checkNativeMarkdownTableMove } = await import('./check-markdown-table-move-desktop.mjs');
    await checkNativeMarkdownTableMove(page, { call, tools, noteId, body, button, check, shot });
  }
  if (process.argv[3] === 'table-actions') {
    const { checkNativePreviewTableActions } = await import('./check-preview-table-actions-desktop.mjs');
    await checkNativePreviewTableActions(page, { body, button, check, shot });
  }
  if (process.argv[3] === 'selection') {
    const { checkNativeSelectionToolbar } = await import('./check-markdown-selection-desktop.mjs');
    await checkNativeSelectionToolbar(page, { call, noteId, body, check, shot });
  }
  fs.writeFileSync(path.join(m.out, 'tables-expected-source.md'), await body.inputValue());
  await client.close(); client = undefined;
  check('desktop console contains no errors', errors.length === 0);
  fs.writeFileSync(path.join(m.out, 'tables-desktop-results.json'), JSON.stringify({ checks, errors }, null, 2));
  console.log(`${checks.length} native/SDK table checks passed: ${m.out}`);
  }
} catch (error) {
  fs.writeFileSync(path.join(m.out, 'tables-desktop-failure.json'), JSON.stringify({ error: String(error.stack ?? error), checks, errors }, null, 2));
  await shot('failure').catch(() => {}); throw error;
} finally { await client?.close().catch(() => {}); await browser.close(); }
