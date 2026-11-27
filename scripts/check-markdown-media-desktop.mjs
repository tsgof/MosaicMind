import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';
import { waitForSavedMarkdown } from './wait-for-saved-markdown.mjs';
import { loadAndPlayInlineMedia, makeInlineMediaFiles, makeInlineVideoPoster } from './markdown-media-fixtures.mjs';

const m = JSON.parse(fs.readFileSync(process.argv[2], 'utf8').replace(/^\uFEFF/u, ''));
const restart = process.argv[3] === 'restart';
const portability = /^com\.mosaicmind\.releasesmoke\.markdown20261018\.t12\.videocover\d{14}$/u.test(m.appId);
if (portability) assert.match(path.basename(m.out), /^cherry-video-cover-portability-desktop-\d{14}$/u);
else assert.match(m.appId, /^com\.mosaicmind\.releasesmoke\.appearance\d+$/u);
const require = createRequire(path.resolve('docs/audit/browser-runtime/node_modules/runtime.cjs'));
const { chromium } = require('playwright');
const browser = await chromium.connectOverCDP('http://127.0.0.1:' + m.port);
const page = browser.contexts()[0].pages().find(p => p.url().includes('tauri.localhost'));
page.setDefaultTimeout(12000);
const errors = [], checks = [];
page.on('pageerror', e => errors.push(e.message));
page.on('console', e => { if (e.type() === 'error') errors.push(e.text()); });
const check = (label, result) => { assert.ok(result, label); checks.push(label); };
const button = name => page.getByRole('button', { name, exact: true });
const shot = name => page.screenshot({ path: path.join(m.out, name + '.png') });
try {
  const proc = JSON.parse(execFileSync('powershell', ['-NoProfile', '-Command', `Get-Process -Id ${Number(m.pid)} | Select-Object Id,Path,@{n='startedAt';e={$_.StartTime.ToString('o')}} | ConvertTo-Json`], { encoding: 'utf8' }));
  const id = await page.evaluate(() => window.__TAURI_INTERNALS__.invoke('draft_recovery_environment', {}));
  check('Verified synthetic PID, EXE, StartTime, app ID and storage', proc.Id === m.pid && proc.Path.toLowerCase() === m.executable.toLowerCase()
    && Date.parse(proc.startedAt) === Date.parse(m.startedAt) && id.appId === m.appId && id.pid === m.pid
    && id.database.toLowerCase() === path.join(process.env.APPDATA, m.appId, 'mosaicmind.db').toLowerCase());
  fs.writeFileSync(path.join(m.out, `identity-${restart}.json`), JSON.stringify({ ...proc, ...id }, null, 2));
  const scripts = await page.evaluate(() => [...document.scripts].map(script => script.src));
  check('Release serves current bundle', scripts.some(src => src && fs.readFileSync('dist/index.html', 'utf8').includes(new URL(src).pathname)));
  const dialog = page.getByRole('dialog', { name: 'AI 与外部连接' });
  if (await dialog.count()) await dialog.press('Escape');
  const body = page.locator('.cm-content').first();
  if (portability && restart) {
    const { openRestoredCoverCopy } = await import('./check-video-cover-portability.mjs');
    await openRestoredCoverCopy({ page, m, body, check });
  } else if (!await page.locator('.cm-editor').count()) {
    if (await page.locator('.note-list-item').count()) await page.locator('.note-list-item').first().click();
    else await page.locator('[aria-label="新建笔记"]').click();
  }
  await page.locator('.cm-editor').waitFor();
  await selectMarkdownDisplay(page, '源码');
  if (!restart) {
    const input = page.getByRole('textbox', { name: '笔记正文', exact: true });
    const seed = '# 本地媒体\n\n';
    await body.evaluate((el, source) => {
      const view = el.cmTile.root.view;
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: source }, selection: { anchor: source.length } });
    }, seed);
    await input.press('Control+End');
    const files = [...makeInlineMediaFiles(m.out), makeInlineVideoPoster(m.out)];
    // Simulate OS drop from synthetic bytes. Import, digesting, authorization,
    // persistence and player reads still go through the production native paths.
    await input.evaluate((node, entries) => {
      const data = new DataTransfer();
      for (const entry of entries) data.items.add(new File([Uint8Array.from(atob(entry.base64), c => c.charCodeAt(0))], entry.name, { type: entry.mime }));
      node.dispatchEvent(new DragEvent('drop', { dataTransfer: data, bubbles: true, cancelable: true }));
    }, files.map(({ name, mime, bytes }) => ({ name, mime, base64: bytes.toString('base64') })));
    await button('确认准备资源').click();
    await button('插入就绪项到当前光标').click();
    if (await button('关闭资源结果').isVisible()) await button('关闭资源结果').click();
    const source = await body.evaluate(el => el.cmTile.root.view.state.doc.toString());
    check('Native-managed import inserts audio and video Markdown references', source.match(/"mosaicmind:media:audio\/wav"/gu)?.length === 1 && source.match(/"mosaicmind:media:video\/mp4"/gu)?.length === 1);
    await selectMarkdownDisplay(page, '分栏');
    await button('设置视频封面').press('Enter');
    const chooser = page.getByRole('combobox', { name: '选择文内图片' });
    await chooser.selectOption({ index: 1 });
    await button('应用封面').click();
    await button('更换视频封面').waitFor();
    const decorated = await body.evaluate(el => el.cmTile.root.view.state.doc.toString());
    check('Only the video title gains the selected native resource reference', decorated.replace(/ poster=mosaicmind-resource:[a-f0-9-]+/u, '') === source && decorated !== source);
    const noteId = await waitForSavedMarkdown(page, decorated);
    const audioId = /mosaicmind-resource:([a-f0-9-]+) "mosaicmind:media:audio\/wav"/u.exec(source)[1];
    const videoId = /mosaicmind-resource:([a-f0-9-]+) "mosaicmind:media:video\/mp4"/u.exec(source)[1];
    const negative = await page.evaluate(async ({ noteId, audioId, videoId }) => {
      const invoke = window.__TAURI_INTERNALS__.invoke;
      const refused = async (command, request) => { try { await invoke(command, request); return false; } catch { return true; } };
      return await Promise.all([
        refused('read_document_media', { noteId: crypto.randomUUID(), id: audioId, mime: 'audio/wav' }),
        refused('read_document_media', { noteId, id: audioId, mime: 'video/mp4' }),
        refused('read_document_resource', { noteId, id: audioId }),
        refused('read_document_resource', { noteId, id: videoId }),
      ]);
    }, { noteId, audioId, videoId });
    check('Native rejects foreign-note, MIME mismatch and image read bypasses', negative.every(Boolean));
    const { checkVideoCoverSdk } = await import('./check-video-cover-sdk.mjs');
    await checkVideoCoverSdk({ page, manifest: m, noteId, check, plain: source, covered: decorated });
    fs.writeFileSync(path.join(m.out, 'durable-source.md'), decorated);
  } else if (!portability) {
    const expected = fs.readFileSync(path.join(m.out, 'durable-source.md'), 'utf8');
    check('Stored media references survived normal restart', await body.evaluate(el => el.cmTile.root.view.state.doc.toString()) === expected);
  }
  await selectMarkdownDisplay(page, '阅读预览');
  await button('加载音频').waitFor();
  const poster = page.locator('img.markdown-video-cover');
  await poster.waitFor();
  check('Authorized PNG cover decodes before any player is mounted', await poster.evaluate(async el => { await el.decode(); return el.naturalWidth === 320 && el.src.startsWith('blob:'); }));
  await shot(restart ? 'restart-cover-preview' : 'cover-preview-before-play');
  check('Reading mode has no video-cover edit action', await page.getByRole('button', { name: /视频封面/u }).count() === 0);
  check('No native player exists before explicit load', await page.locator('.markdown-inline-media audio,.markdown-inline-media video').count() === 0);
  await loadAndPlayInlineMedia(page, 'audio');
  check('Native WAV bytes decode, seek, play and pause in WebView2', true);
  const player = await loadAndPlayInlineMedia(page, 'video');
  check('Managed blob cover is passed to the native video', !!(await player.getAttribute('poster'))?.startsWith('blob:'));
  check('Native MP4 bytes decode, seek, play and pause in WebView2', true);
  await shot(restart ? 'restart-media' : 'native-media-playing');
  await selectMarkdownDisplay(page, '源码');
  check('Leaving reading view releases both players', await page.locator('.markdown-inline-media audio,.markdown-inline-media video').count() === 0);
  if (portability && !restart) {
    const { checkVideoCoverPortability } = await import('./check-video-cover-portability.mjs');
    await checkVideoCoverPortability({ page, m, body, button, shot, check });
  }
  check('Clean WebView2 console', errors.length === 0);
  console.log(`${checks.length} WebView2 checks passed`);
} catch (error) {
  await shot(restart ? 'restart-failure' : 'desktop-failure').catch(() => {});
  throw error;
} finally {
  fs.writeFileSync(path.join(m.out, `media-results-${restart}.json`), JSON.stringify({ checks, errors }, null, 2));
  await browser.close();
}
