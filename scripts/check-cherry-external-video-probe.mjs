import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createServer } from 'node:http';
import { withCherryTestBrowser } from './cherry-test-browser.mjs';
import { cherryVideoFixture, makeInlineMediaFiles } from './markdown-media-fixtures.mjs';

// Interaction research only. The sole playable bytes are synthetic and served on loopback.
// Production would use the native public-HTTPS transport, not this fixture endpoint.
const out = path.resolve(`docs/audit/cherry-external-video-probe-${Date.now()}`);
fs.mkdirSync(out, { recursive: true });
const movie = makeInlineMediaFiles(out)[1];
const baseCsp = JSON.parse(fs.readFileSync('src-tauri/tauri.conf.json', 'utf8')).app.security.csp;
const checks = [];
const hits = [];
const html = `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>外链视频 · 交互原型</title>
<link rel="icon" href="data:,"><style>body{font:16px/1.6 system-ui;margin:20px}main{max-width:650px;margin:auto}
article{border:1px solid #888;padding:12px}dialog{max-width:calc(100% - 80px)}video{display:block;max-width:100%}</style>
<main><h1>外链视频 · 交互原型</h1><article><p>合成影片</p><p>外链未加载 · cherry-media.example.invalid</p>
<button id="open">加载外链视频…</button> <button id="stop" hidden>取消加载／关闭播放器</button>
<p role="status" id="status"></p><div id="player"></div></article></main>
<dialog><p>仅连接视频来源 cherry-media.example.invalid。不会加载外链封面。</p>
<button id="cancel" autofocus>取消</button> <button id="confirm">确认加载</button></dialog><script src="/probe.js"></script>`;
const script = `
const open = document.querySelector('#open'), stop = document.querySelector('#stop');
const dialog = document.querySelector('dialog'), status = document.querySelector('#status'), player = document.querySelector('#player');
let pending, objectUrl;
open.onclick = () => dialog.showModal();
document.querySelector('#cancel').onclick = () => dialog.close();
stop.onclick = () => {
  pending?.abort(); pending = undefined;
  player.replaceChildren();
  if (objectUrl) URL.revokeObjectURL(objectUrl);
  objectUrl = undefined; stop.hidden = true; open.hidden = false; open.focus(); status.textContent = '未加载';
};
document.querySelector('#confirm').onclick = async () => {
  dialog.close(); open.hidden = true; stop.hidden = false; stop.focus(); status.textContent = '正在加载';
  const controller = pending = new AbortController();
  try {
    const response = await fetch('/fixture' + location.search, { signal: controller.signal, credentials:'omit', referrerPolicy:'no-referrer', redirect:'error' });
    if (!response.ok || response.headers.get('content-type') !== 'video/mp4') throw new Error('响应不是 MP4 视频');
    if (Number(response.headers.get('content-length')) > 8 * 1024 * 1024) throw new Error('视频超过 8 MiB');
    const bytes = await response.blob(); // only the test fixture; production must cap streamed chunks too
    if (controller !== pending) return;
    objectUrl = URL.createObjectURL(bytes);
    const video = document.createElement('video');
    video.controls = true; video.preload = 'metadata'; video.src = objectUrl;
    video.onloadedmetadata = () => { if (controller === pending) status.textContent = '已加载，等待播放'; };
    video.onerror = () => { if (controller === pending) status.textContent = '无法解码'; };
    player.replaceChildren(video);
  } catch (error) {
    if (controller !== pending) return;
    controller.abort(); pending = undefined;
    stop.hidden = true; open.hidden = false; open.focus(); status.textContent = error.message;
  }
};`;
const server = createServer((request, response) => {
  const url = new URL(request.url, 'http://127.0.0.1');
  if (url.pathname === '/') return response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': baseCsp }).end(html);
  if (url.pathname === '/probe.js') return response.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8' }).end(script);
  if (url.pathname !== '/fixture') return response.writeHead(404).end();
  const hit = { query: url.search, referer: request.headers.referer, cookie: request.headers.cookie, closed: false };
  hits.push(hit);
  const mode = url.searchParams.get('mode');
  if (mode === 'wrong' || mode === 'large') {
    response.writeHead(200, { 'Content-Type': mode === 'wrong' ? 'text/html' : 'video/mp4', 'Content-Length': 10 * 1024 * 1024 });
    response.flushHeaders();
    response.on('close', () => { hit.closed = true; });
    return;
  }
  const send = () => response.writeHead(200, { 'Content-Type': movie.mime }).end(movie.bytes);
  if (mode !== 'slow') return send();
  const timer = setTimeout(send, 5000);
  response.on('close', () => { hit.closed = true; clearTimeout(timer); });
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const address = `http://127.0.0.1:${server.address().port}/`;
const check = (label, value) => { assert.ok(value, label); checks.push(label); };
try {
  await withCherryTestBrowser({ out, address }, async ({ page, screenshot }) => {
    const traffic = [];
    await page.addInitScript(() => {
      window.revokedVideoUrls = [];
      const revoke = URL.revokeObjectURL.bind(URL);
      URL.revokeObjectURL = url => { window.revokedVideoUrls.push(url); revoke(url); };
    });
    page.on('request', request => traffic.push(request.url()));
    await page.setViewportSize({ width: 1200, height: 760 });
    await page.goto(address);
    const status = page.getByRole('status');
    const trigger = page.getByRole('button', { name: /加载外链视频/u });
    const confirm = page.getByRole('button', { name: '确认加载' });
    const player = page.locator('video');
    await screenshot('01-unloaded');
    await trigger.press('Enter');
    await screenshot('02-confirm');
    await page.keyboard.press('Escape');
    check('unopened preview and cancelled review send no media request', hits.length === 0 && await player.count() === 0);
    check('cancel returns keyboard focus', await trigger.evaluate(button => document.activeElement === button));
    await page.context().addCookies([{ name: 'probe', value: 'never-send', url: address }]);
    await trigger.press('Enter');
    await confirm.click();
    await status.filter({ hasText: '已加载，等待播放' }).waitFor();
    check('confirmation makes a single anonymous request without a referrer', hits.length === 1 && !hits[0].cookie && !hits[0].referer);
    assert.deepEqual(await player.evaluate(el => [el.src.startsWith('blob:'), el.controls, el.paused, el.autoplay, el.currentTime]), [true, true, true, false, 0]);
    await player.evaluate(el => { el.currentTime = 1.5; return el.play(); });
    await page.waitForFunction(() => document.querySelector('video')?.currentTime > 1.6);
    await player.evaluate(el => el.pause());
    check('native controls support a paused, seekable video', await player.evaluate(el => el.paused && el.currentTime > 1.6));
    await screenshot('03-playback');
    const url = await player.getAttribute('src');
    await page.getByRole('button', { name: /关闭播放器/u }).click();
    check('close clears player and restores load control', await player.count() === 0 && await trigger.isVisible());
    check('close revokes the original blob URL', await page.evaluate(url => window.revokedVideoUrls.includes(url), url));
    await page.setViewportSize({ width: 500, height: 760 });
    for (const [mode, expected] of [['wrong', '响应不是 MP4 视频'], ['large', '视频超过 8 MiB']]) {
      await page.goto(`${address}?mode=${mode}`);
      await trigger.press('Enter'); await confirm.click();
      await status.filter({ hasText: expected }).waitFor();
      check(`${mode} response is rejected without mounting a player`, await player.count() === 0 && await trigger.isVisible());
    }
    await page.goto(`${address}?mode=slow`);
    await trigger.press('Enter'); await confirm.click();
    await status.filter({ hasText: '正在加载' }).waitFor();
    for (let i = 0; !hits.some(hit => hit.query === '?mode=slow') && i < 50; i++) await new Promise(resolve => setTimeout(resolve, 20));
    await screenshot('04-pending-narrow');
    await page.getByRole('button', { name: /取消加载/u }).click();
    for (let i = 0; !hits.some(hit => hit.query === '?mode=slow' && hit.closed) && i < 50; i++) await new Promise(resolve => setTimeout(resolve, 20));
    check('cancel interrupts an in-flight response and mounts no player', hits.some(hit => hit.query === '?mode=slow' && hit.closed) && await player.count() === 0);
    check('no network request left the fixture origin', traffic.every(url => url.startsWith(address) || url.startsWith('blob:')) && !traffic.includes(cherryVideoFixture.cover));
  });
} finally {
  fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ checks, hits, sourceFixture: cherryVideoFixture.source }, null, 2));
  server.closeAllConnections();
  await new Promise(resolve => server.close(resolve));
  console.log(`${checks.length} prototype checks; evidence: ${out}`);
}
