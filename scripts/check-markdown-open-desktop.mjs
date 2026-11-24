import { openPageEditorOptions } from './page-appearance-controls.mjs';
// No shell defaults or real databases touched. Activated argv matches the NSIS Open With command.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { execFile, execFileSync } from 'node:child_process';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';
import { waitForSavedMarkdown } from './wait-for-saved-markdown.mjs';

const m = JSON.parse(fs.readFileSync(process.argv[2], 'utf8').replace(/^\uFEFF/u, ''));
assert.match(m.appId, /^com\.mosaicmind\.releasesmoke\.appearance\d+$/u);
assert.equal(path.dirname(m.fixture), m.out);
const require = createRequire(path.resolve('docs/audit/browser-runtime/node_modules/runtime.cjs'));
const { chromium } = require('playwright');
const browser = await chromium.connectOverCDP(`http://127.0.0.1:${m.port}`);
const page = browser.contexts()[0].pages().find(p => p.url().includes('tauri.localhost'));
const checks = [], errors = [];
page.on('pageerror', error => errors.push(error.message));
page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
const check = (name, ok) => { assert.ok(ok, name); checks.push(name); };
const button = name => page.getByRole('button', { name, exact: true });
const sql = (query, values = []) => page.evaluate(({ query, values }) =>
  window.__TAURI_INTERNALS__.invoke('plugin:sql|select', { db: 'sqlite:mosaicmind.db', query, values }), { query, values });
const invoke = (command, args = {}) => page.evaluate(({ command, args }) => window.__TAURI_INTERNALS__.invoke(command, args), { command, args });
const shot = name => page.screenshot({ path: path.join(m.out, name + '.png') });
const dialog = page.getByRole('dialog', { name: 'Windows Markdown 导入预检' });
const offer = page.getByRole('complementary', { name: 'Windows Markdown 打开请求' });
const initial = '# Cold association\r\n\r\nTail  \r\n';
const title = 'cold unicode file';
try {
  const proc = JSON.parse(execFileSync('powershell', ['-NoProfile', '-Command', `Get-Process -Id ${Number(m.pid)} | Select-Object Id,Path,@{n='startedAt';e={$_.StartTime.ToString('o')}} | ConvertTo-Json`], { encoding: 'utf8' }));
  const identity = await invoke('draft_recovery_environment');
  check('PID, EXE, StartTime, appId and synthetic SQLite verified before any writes', proc.Id === m.pid && proc.Path.toLowerCase() === m.executable.toLowerCase() && Date.parse(proc.startedAt) === Date.parse(m.startedAt) && identity.appId === m.appId && identity.pid === m.pid && identity.database.toLowerCase() === path.join(process.env.APPDATA, m.appId, 'mosaicmind.db').toLowerCase());
  const html = fs.readFileSync('dist/index.html', 'utf8');
  check('WebView serves the current Release bundle', await page.evaluate(html => Array.from(document.scripts).some(s => s.src && html.includes(new URL(s.src).pathname)), html));
  const count = async () => (await sql('SELECT COUNT(*) AS n FROM notes'))[0].n;
  const fileMenu = async (label, group) => {
    await page.locator('[data-file-trigger]').click();
    if (group) await page.getByRole('menuitem', { name: group, exact: true }).click();
    await page.getByRole('menuitem', { name: label, exact: true }).click();
  };
  const information = async () => {
    await fileMenu('文档详情…');
    await page.getByText('工作区副本 · 通过 Windows 打开 Markdown 后导入', { exact: true }).waitFor();
  };
  if (process.argv[3] === 'restart') {
    check('restart has no old activation offer', await invoke('markdown_open_offer') === null);
    await button(title).click();
    await information(); await shot('restart-copy-marker');
    const [row] = await sql('SELECT content_json FROM notes WHERE title=$1', [title]);
    check('original body and format plus persistent workspace-copy identity survive restart', JSON.parse(row.content_json).source === initial && JSON.parse(row.content_json).textFormat.bom && await page.getByText('工作区副本 · 通过 Windows 打开 Markdown 后导入').isVisible());
    await page.keyboard.press('Escape');
  } else {
    await offer.waitFor();
    check('cold activation queues only the basename without importing or opening a modal', (await offer.innerText()).includes('cold unicode file.md') && !await dialog.count() && await count() === 0);
    const pending = await invoke('markdown_open_offer');
    check('offer only exposes opaque ID and basename, never an absolute path', JSON.stringify(Object.keys(pending).sort()) === '["id","name"]');
    let denied = false;
    try { await invoke('accept_markdown_open_offer', { id: m.fixture }); } catch { denied = true; }
    check('renderer cannot authorize a raw path instead of the pending offer ID', denied && (await invoke('markdown_open_offer')).id === pending.id);
    await shot('cold-unread');
    await button('读取并预检').click(); await button('确认导入为工作区副本').waitFor();
    check('preflight shows exact BOM/CRLF and inert source without writing a note', (await dialog.innerText()).includes('UTF-8 BOM · CRLF') && (await dialog.locator('pre').textContent()).includes('Tail  ') && await count() === 0);
    await shot('cold-preflight');
    await page.setViewportSize({ width: 760, height: 560 });
    await page.evaluate(() => document.documentElement.dataset.theme = 'dark');
    check('narrow dark preview keeps the dialog and its content on screen', await dialog.evaluate(n => {
      const box = n.getBoundingClientRect(); return box.left >= 0 && box.right <= innerWidth && n.scrollWidth <= n.clientWidth;
    }));
    await shot('cold-preflight-dark-760');
    await page.evaluate(() => document.documentElement.dataset.theme = 'light');
    await page.setViewportSize({ width: 1280, height: 820 });
    const after = Buffer.from('# External edit after preflight\n');
    fs.writeFileSync(m.fixture, after); // This is the synthetic run's exact owned fixture; no real files.
    await button('确认导入为工作区副本').click();
    const opened = page.getByRole('button', { name: /^打开导入文档/u });
    await opened.waitFor();
    const [row] = await sql('SELECT id,content_json FROM notes WHERE title=$1', [title]);
    check('confirm imports only the frozen original and never rewrites the disk file', JSON.parse(row.content_json).source === initial && fs.readFileSync(m.fixture).equals(after) && await count() === 1);
    check('success result labels the new note as a workspace copy', (await dialog.innerText()).includes('工作区副本 · 文档 ID'));
    await shot('cold-copy-result');
    await opened.click(); await information(); await page.keyboard.press('Escape');
    await fileMenu('Markdown 文档…', '从磁盘导入');
    await button('关闭结果').click();
    await selectMarkdownDisplay(page, '源码'); await openPageEditorOptions(page);
    await page.getByRole('combobox', { name: '正文输入方式' }).selectOption('compatible'); await button('页面与阅读').click();
    const body = page.locator('textarea.markdown-native-input');
    await body.press('Control+End'); await body.press('x'); const draft = await body.inputValue();
    const launch = fixture => new Promise((resolve, reject) => execFile(m.executable, ['--open-markdown', fixture], { windowsHide: true }, error => error ? reject(error) : resolve()));
    const invalid = path.join(m.out, 'warm-invalid-中文.md'); fs.writeFileSync(invalid, Buffer.from([0xff, 0xfe]));
    await launch(invalid); await offer.waitFor();
    check('warm launch reaches the original PID without changing the existing editor or opening a modal', (await invoke('draft_recovery_environment')).pid === m.pid && (await offer.innerText()).includes('warm-invalid-中文.md') && await body.inputValue() === draft && !await dialog.count());
    await button('读取并预检').click(); await dialog.getByRole('alert').filter({ hasText: '非法 UTF-8' }).waitFor();
    check('invalid bytes report an error and cannot be confirmed', !await button('确认导入为工作区副本').count() && await count() === 1 && await body.inputValue() === draft);
    await shot('warm-invalid'); await button('关闭结果').click();
    await launch(m.fixture); await offer.waitFor(); await button('忽略请求').click(); await offer.waitFor({ state: 'hidden' });
    check('dismissed activation leaves no offer, modal, imported copy or editor replacement', await invoke('markdown_open_offer') === null && !await dialog.count() && await count() === 1 && await body.inputValue() === draft);
    // Undo our synthetic edit so the exact imported file is what the restart phase checks.
    await body.press('Control+z'); await body.press('Control+s'); await waitForSavedMarkdown(page, initial);
  }
  await fileMenu('关闭当前文档');
  await page.locator('.cm-editor').waitFor({ state: 'detached' });
  check('zero renderer errors', errors.length === 0);
  fs.writeFileSync(path.join(m.out, `results-${process.argv[3]}.json`), JSON.stringify({ checks, errors }, null, 2));
  console.log(`${checks.length} desktop checks passed`);
} catch (error) {
  await shot(`failure-${process.argv[3]}`).catch(() => undefined);
  fs.writeFileSync(path.join(m.out, 'failure.json'), JSON.stringify({ error: error.stack, checks, errors }, null, 2));
  throw error;
} finally { await browser.close(); }
