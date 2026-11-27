import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { build, preview } from 'vite';
import { cherryWorkbenchEntry } from './cherry-workbench-fixture.mjs';
import { cherryWorkbenchHtml } from './cherry-workbench-source.mjs';
import { withCherryTestBrowser } from './cherry-test-browser.mjs';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';
import { cherryVideoFixture, makeInlineMediaFiles } from './markdown-media-fixtures.mjs';

const source = `# 外链视频验收\n\n${cherryVideoFixture.source}\n\n\`${cherryVideoFixture.source}\`\n\n<video src="${cherryVideoFixture.movie}"></video>\n`;
const out = path.resolve(`docs/audit/markdown-external-video-${Date.now()}`);
fs.mkdirSync(out, { recursive: true });
const media = makeInlineMediaFiles(out)[1];
const index = path.join(out, 'index.html');
fs.writeFileSync(index, cherryWorkbenchHtml);
fs.writeFileSync(path.join(out, 'editor.tsx'), cherryWorkbenchEntry(source, { switchDocuments: true }));
const site = path.join(out, 'site');
const config = JSON.parse(fs.readFileSync('src-tauri/tauri.conf.json', 'utf8'));
await build({ build: { outDir: site, copyPublicDir: false, rolldownOptions: { input: index } } });
const server = await preview({ build: { outDir: site }, preview: {
  host: '127.0.0.1', port: 0, headers: { 'Content-Security-Policy': config.app.security.csp },
} });
const checks = [], network = [];
try {
  const address = new URL(path.relative(process.cwd(), index).split(path.sep).join('/'), server.resolvedUrls.local[0]).href;
  await withCherryTestBrowser({ out, address }, async ({ page, screenshot }) => {
    await page.addInitScript(({ body }) => {
      const state = window.videoTest = { commands: [], revoked: [], mode: 'normal' };
      const revoke = URL.revokeObjectURL;
      URL.revokeObjectURL = url => { state.revoked.push(url); revoke(url); };
      const bytes = () => Uint8Array.from(atob(body), c => c.charCodeAt(0)).buffer;
      window.__TAURI_INTERNALS__ = { invoke: async (command, args) => {
        state.commands.push([command, args]);
        if (command === 'cancel_external_video') return;
        if (command !== 'download_external_video') throw new Error(`Unexpected IPC: ${command}`);
        if (state.mode === 'deny') throw '不跟随跳转，请核对最终视频地址。';
        if (state.mode === 'delay') return new Promise(resolve => { state.finish = () => resolve(bytes()); });
        return bytes();
      } };
    }, { body: media.bytes.toString('base64') });
    page.on('request', request => network.push(request.url()));
    const check = async (name, operation) => { await operation(); checks.push(name); await screenshot(name); };
    const trigger = page.getByRole('button', { name: /加载外链视频…/u });
    const dialog = page.getByRole('dialog', { name: '加载外链视频' });
    const player = page.getByRole('group', { name: '合成影片' }).locator('video');
    const review = () => trigger.press('Enter');
    const confirm = () => dialog.getByRole('button', { name: '确认加载' }).click();
    const commandLog = () => page.evaluate(() => window.videoTest.commands);
    const state = () => page.evaluate(() => {
      const { draft, session } = window.editorAcceptance.store.getState();
      return [draft.content.source, session.sessionId, session.localVersion, session.baseRevision];
    });
    await page.setViewportSize({ width: 1200, height: 800 });
    await page.goto(address);
    await selectMarkdownDisplay(page, '分栏');
    await trigger.waitFor();
    const before = await state();
    await check('01-inert-preview', async () => {
      assert.equal(await trigger.count(), 1);
      assert.equal(await page.locator('video').count(), 0);
      assert.deepEqual(await commandLog(), []);
    });
    await check('02-review-cancel', async () => {
      await review();
      await dialog.getByText(cherryVideoFixture.movie, { exact: true }).waitFor();
      await screenshot('02-review');
      assert.deepEqual(await commandLog(), []);
      await page.keyboard.press('Escape');
      assert.ok(await trigger.evaluate(el => document.activeElement === el));
      assert.deepEqual(await commandLog(), []);
    });
    await check('03-native-player', async () => {
      await trigger.evaluate(el => el.click());
      assert.equal(await dialog.count(), 0, 'synthetic click cannot review or start');
      await review();
      await dialog.getByRole('button', { name: '确认加载' }).evaluate(el => el.click());
      assert.equal((await commandLog()).length, 0, 'synthetic confirmation cannot start');
      await confirm();
      await page.waitForFunction(() => document.querySelector('video')?.videoWidth > 0);
      assert.deepEqual(await player.evaluate(el => [el.controls, el.paused, el.autoplay, el.poster, el.src.startsWith('blob:')]), [true, true, false, '', true]);
      await player.evaluate(el => { el.currentTime = 1.5; return el.play(); });
      await page.waitForFunction(() => document.querySelector('video')?.currentTime > 1.6);
      await player.evaluate(el => el.pause());
      const [[command, arg]] = await commandLog();
      assert.equal(command, 'download_external_video');
      assert.equal(arg.url, cherryVideoFixture.movie);
      assert.deepEqual(Object.keys(arg).sort(), ['id', 'url']);
      assert.deepEqual(await state(), before);
    });
    await check('04-close-releases', async () => {
      const blob = await player.getAttribute('src');
      await page.getByRole('button', { name: '关闭播放器', exact: true }).click();
      assert.equal(await player.count(), 0);
      assert.ok(await page.evaluate(url => window.videoTest.revoked.includes(url), blob));
    });
    await selectMarkdownDisplay(page, '阅读预览');
    await page.setViewportSize({ width: 500, height: 700 });
    await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; window.videoTest.mode = 'deny'; });
    await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' });
    await check('05-failure-retry', async () => {
      await review(); await confirm();
      await page.getByRole('status').filter({ hasText: '不跟随跳转' }).waitFor();
      assert.equal(await player.count(), 0);
      assert.ok(await trigger.isVisible());
    });
    await check('06-cancel-stale-result', async () => {
      await page.evaluate(() => { window.videoTest.mode = 'delay'; });
      await review(); await confirm();
      await page.getByRole('status').filter({ hasText: '正在加载外链视频' }).waitFor();
      await screenshot('06-loading');
      await selectMarkdownDisplay(page, '源码');
      await page.waitForFunction(() => window.videoTest.commands.at(-1)?.[0] === 'cancel_external_video');
      const logs = await commandLog();
      assert.equal(logs.at(-2)[1].id, logs.at(-1)[1].id);
      await page.evaluate(() => { window.videoTest.finish(); });
      await selectMarkdownDisplay(page, '阅读预览');
      await trigger.waitFor();
      assert.equal(await player.count(), 0);
      assert.deepEqual(await state(), before);
      assert.ok(network.every(url => url.startsWith('blob:') || new URL(url).origin === new URL(address).origin));
    });
  });
} finally {
  fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ checks, network }, null, 2));
  await new Promise(resolve => server.httpServer.close(resolve));
  console.log(`${checks.length} browser groups; evidence: ${out}`);
}
