import { openPageEditorOptions } from './page-appearance-controls.mjs';
// Real production WebView2/native SQLite. Requires a fresh independent process manifest.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { checkNavigationMcp } from './quick-navigation-mcp-cases.mjs';
const m = JSON.parse(fs.readFileSync(process.argv[2], 'utf8').replace(/^\uFEFF/u, ''));
assert.match(m.appId, /^com\.mosaicmind\.releasesmoke\.navigation\d+$/u);
const require = createRequire(path.resolve(process.env.MOSAICMIND_BROWSER_NODE_MODULES ?? 'docs/audit/navigation-browser-runtime/node_modules', '__desktop__.cjs'));
const { chromium } = require('playwright');
const processInfo = () => {
  try {
    const raw = execFileSync('powershell', ['-NoProfile', '-Command', `Get-Process -Id ${Number(m.pid)} -ErrorAction SilentlyContinue | Select-Object Id,Path,@{n='startedAt';e={$_.StartTime.ToString('o')}} | ConvertTo-Json`], { encoding: 'utf8' }).trim();
    return raw ? JSON.parse(raw) : null;
  } catch (error) { if (error.status === 1 && !error.stdout?.length && !error.stderr?.length) return null; throw error; }
};
const p = processInfo(); assert.ok(p); assert.equal(p.Id, m.pid); assert.equal(p.Path.toLowerCase(), m.executable.toLowerCase()); assert.equal(Date.parse(p.startedAt), Date.parse(m.startedAt));
const browser = await chromium.connectOverCDP('http://127.0.0.1:' + m.port);
const page = browser.contexts()[0].pages().find(p => p.url().includes('tauri.localhost'));
assert.ok(page); page.setDefaultTimeout(20000);
const errors = [], checks = [], phase = process.argv[3] ?? 'initial';
page.on('pageerror', e => errors.push(e.message)); page.on('console', e => { if (e.type() === 'error') errors.push(e.text()); });
const check = (name, value) => { assert.ok(value, name); checks.push(name); };
const button = name => page.getByRole('button', { name, exact: true });
try {
  const identity = await page.evaluate(() => window.__TAURI_INTERNALS__.invoke('draft_recovery_environment', {}));
  check('PID/EXE/StartTime/appId/synthetic storage verified before writes', identity.appId === m.appId && identity.pid === m.pid && identity.database.toLowerCase() === path.join(process.env.APPDATA, m.appId, 'mosaicmind.db').toLowerCase());
  fs.writeFileSync(path.join(m.out, `identity-${phase}.json`), JSON.stringify({ ...p, ...identity }, null, 2));
  if (!await page.locator('.cm-editor').count()) {
    if (await page.locator('.note-list-item').count()) await page.locator('.note-list-item').first().click();
    else await button('新建笔记').first().click();
  }
  await page.locator('.cm-editor').waitFor();
  const rail = page.getByRole('navigation', { name: '文档左侧快速导航' });
  if (phase === 'mcp') {
    await checkNavigationMcp(page, m, check);
  } else if (phase === 'initial') {
    await button('源码').click(); await openPageEditorOptions(page);
    await page.getByRole('combobox', { name: '正文输入方式' }).selectOption('compatible'); await button('页面与阅读').click();
    const body = page.locator('textarea.markdown-native-input'); await body.waitFor();
    const replaceSource = insert => page.locator('.cm-content').evaluate((node, text) => {
      const view = node.cmTile.root.view;
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text }, selection: { anchor: 0 } });
    }, insert);
    await replaceSource('# 合成手记\n\n## 河岸\n\n### 起点\n\n### 码头\n\n## 老城');
    const chapter = rail.locator('[data-quick-id]:enabled').filter({ hasText: /^河岸$/u });
    await chapter.hover();
    const branch = page.getByRole('dialog', { name: '章节分支' });
    await branch.waitFor();
    const children = branch.getByRole('list', { name: '下一级标题' });
    check('production branch exposes only the immediate headings and the compact bookmark icon',
      (await children.getByRole('button').allTextContents()).join('|') === '起点|码头' && await branch.getByRole('button', { name: '书签', exact: true }).isVisible());
    await page.screenshot({ path: path.join(m.out, 'desktop-chapter-marks.png') });
    await children.getByRole('button', { name: '码头', exact: true }).click();
    await page.waitForFunction(() => {
      const input = document.querySelector('textarea.markdown-native-input');
      return input?.value.slice(input.selectionStart).startsWith('### 码头');
    });
    check('production branch link moves the native editor caret', true);
    const source = '桌面快速导航验收。\n\n持久化目标 🧩。\n\n结束。'; await replaceSource(source);
    fs.writeFileSync(path.join(m.out, 'expected-source.md'), source);
    const target = rail.locator('[data-quick-id]').filter({ hasText: '持久化目标' }); await target.hover();
    const card = page.getByRole('dialog', { name: '段落摘要' }); await card.waitFor();
    const before = await body.evaluate(n => [n.selectionStart, n.selectionEnd]);
    await card.getByRole('button', { name: '添加书签' }).click(); await card.getByRole('button', { name: '取消书签' }).waitFor();
    check('native bookmark transaction leaves source selection intact', JSON.stringify(await body.evaluate(n => [n.selectionStart, n.selectionEnd])) === JSON.stringify(before));
    await card.getByRole('textbox', { name: '书签名称' }).fill('重启书签'); await card.getByRole('button', { name: '保存名称' }).click();
    await page.waitForFunction(async () => { const rows = await window.__TAURI_INTERNALS__.invoke('plugin:sql|select', { db: 'sqlite:mosaicmind.db', query: 'SELECT record_json FROM navigation_bookmarks', values: [] }); return rows.some(row => JSON.parse(row.record_json).label === '重启书签'); });
    await page.waitForFunction(async () => {
      const rows = await window.__TAURI_INTERNALS__.invoke('plugin:sql|select', { db: 'sqlite:mosaicmind.db', query: 'SELECT count(*) AS n FROM navigation_bookmark_operations', values: [] }); return rows[0].n === 2;
    });
    check('native record and original receipt are persisted', true);
    await page.screenshot({ path: path.join(m.out, 'desktop-bookmark-created.png') });
    await openPageEditorOptions(page);
    const style = page.getByRole('combobox', { name: '快速导航样式' });
    check('default style is branch', await style.inputValue() === 'branch');
    await style.selectOption('classic');
    await page.getByRole('checkbox', { name: '左侧快速导航' }).uncheck();
    await page.getByText('外观已保存', { exact: true }).waitFor();
    await button('页面与阅读').click();
    check('setting hides navigation in real desktop', !await rail.isVisible());
  } else {
    check('navigation setting survives process restart', !await rail.isVisible());
    await openPageEditorOptions(page);
    check('classic style survives process restart', await page.getByRole('combobox', { name: '快速导航样式' }).inputValue() === 'classic');
    await page.getByRole('checkbox', { name: '左侧快速导航' }).check(); await button('页面与阅读').click();
    await button('源码').click(); const body = page.locator('textarea.markdown-native-input'); await body.waitFor();
    check('saved source survives restart exactly', await body.inputValue() === fs.readFileSync(path.join(m.out, 'expected-source.md'), 'utf8'));
    await button('查看书签').click(); const target = rail.getByRole('button', { name: '定位书签：重启书签' }); await target.waitFor();
    check('bookmark metadata survives restart and resolves against new session', await target.isEnabled());
    await target.click();
    const selected = await body.evaluate(n => n.value.slice(n.selectionStart).split('\n')[0]); check('restart bookmark returns to original paragraph', selected === '持久化目标 🧩。');
    await page.screenshot({ path: path.join(m.out, 'desktop-bookmark-restart.png') });
    await rail.getByRole('button', { name: '删除书签：重启书签' }).click(); await rail.getByText('暂无书签').waitFor();
    check('native removal synchronizes UI', true);
  }
  const expected = fs.readFileSync(path.join(m.out, 'expected-source.md'), 'utf8');
  await page.waitForFunction(async source => {
    const rows = await window.__TAURI_INTERNALS__.invoke('plugin:sql|select', { db: 'sqlite:mosaicmind.db', query: 'SELECT content_json FROM notes WHERE deleted_at IS NULL', values: [] });
    return rows.some(row => JSON.parse(row.content_json).source === source);
  }, expected);
  check('real autosave is durable before normal close', true); check('no browser errors', errors.length === 0);
  const beforeClose = processInfo(); assert.deepEqual(beforeClose, p);
  await page.evaluate(() => window.__TAURI_INTERNALS__.invoke('plugin:window|close', { label: 'main' })).catch(() => {});
  for (let i = 0; i < 20 && processInfo(); i++) await new Promise(resolve => setTimeout(resolve, 250));
  check('verified synthetic process closed normally', processInfo() === null);
  fs.writeFileSync(path.join(m.out, `${phase}-results.json`), JSON.stringify({ checks, errors }, null, 2));
  console.log(`${checks.length} desktop checks passed (${phase}); ${m.out}`);
} catch (error) {
  await page.screenshot({ path: path.join(m.out, `${phase}-failure.png`) }).catch(() => {});
  fs.writeFileSync(path.join(m.out, `${phase}-failure.json`), JSON.stringify({ error: String(error.stack ?? error), checks, errors, text: await page.locator('body').innerText().catch(() => '') }, null, 2));
  throw error;
} finally { await browser.close(); }
