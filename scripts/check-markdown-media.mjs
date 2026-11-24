import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createServer } from 'vite';
import { withCherryTestBrowser } from './cherry-test-browser.mjs';
import { cherryWorkbenchEntry } from './cherry-workbench-fixture.mjs';
import { cherryWorkbenchHtml } from './cherry-workbench-source.mjs';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';
import { loadAndPlayInlineMedia, makeInlineMediaFiles } from './markdown-media-fixtures.mjs';

const out = path.resolve(`docs/audit/markdown-inline-media-${Date.now()}`);
fs.mkdirSync(out, { recursive: true });
const media = makeInlineMediaFiles(out).map((file, i) => ({ ...file, id: `11111111-1111-4111-8111-00000000000${i}` }));
const [audio, video] = media;
const foreign = '99999999-9999-4999-8999-999999999999';
const link = ({ name, id, mime }) => `[${name}](mosaicmind-resource:${id} "mosaicmind:media:${mime}")`;
const fixture = ['# 正文媒体', '', link(audio), '', link(video), '', '<video src="https://example.invalid/a.mp4" autoplay></video>', '', '[普通链接](https://example.invalid/a.mp4 "mosaicmind:media:video/mp4")', '', link({ name: '未获授权.wav', id: foreign, mime: audio.mime })].join('\n');
const index = path.join(out, 'index.html');
fs.writeFileSync(index, cherryWorkbenchHtml);
fs.writeFileSync(path.join(out, 'editor.tsx'), cherryWorkbenchEntry(fixture, { writing: true }));
const server = await createServer({ optimizeDeps: { entries: [index] }, server: { host: '127.0.0.1', port: 0, hmr: false, watch: { ignored: ['**/src-tauri/**', '**/docs/audit/**'] } } });
const checks = [];
try {
  await server.listen();
  const address = `http://127.0.0.1:${server.httpServer.address().port}/${path.relative(process.cwd(), index).split(path.sep).join('/')}?layout=writing`;
  await withCherryTestBrowser({ out, address }, async ({ page, screenshot }) => {
    await page.addInitScript(files => {
      const revoked = [], requests = [];
      window.mediaEvidence = { revoked, requests };
      const revoke = URL.revokeObjectURL;
      URL.revokeObjectURL = url => { revoked.push(url); revoke(url); };
      window.__TAURI_INTERNALS__ = { invoke: async (command, request) => {
        if (command !== 'read_document_media') throw new Error('Unexpected isolated browser IPC ' + command);
        requests.push(request);
        const file = files.find(item => item.id === request.id && item.mime === request.mime);
        if (!file || request.noteId !== window.editorAcceptance.store.getState().session.noteId) throw new Error('资源缺失或未获此文档关联授权');
        return Uint8Array.from(atob(file.data), c => c.charCodeAt(0)).buffer;
      } };
    }, media.map(({ id, mime, bytes }) => ({ id, mime, data: bytes.toString('base64') })));
    await page.setViewportSize({ width: 1200, height: 900 });
    await page.goto(address);
    await page.waitForFunction(() => !!window.editorAcceptance?.view());
    await selectMarkdownDisplay(page, '分栏');
    const check = async (name, run) => { await run(); checks.push(name); await screenshot(name); };
    await check('01-no-auto-read', async () => {
      await page.getByRole('button', { name: '加载视频', exact: true }).waitFor();
      assert.equal(await page.locator('audio,video').count(), 0);
      assert.equal(await page.locator('.markdown-inline-media').count(), 3);
      assert.deepEqual(await page.evaluate(() => window.mediaEvidence.requests), []);
    });
    await check('02-audio', async () => {
      // The last audio is deliberately unauthorized.
      await page.getByRole('button', { name: '加载音频', exact: true }).last().waitFor();
      await page.locator('.markdown-inline-media').last().getByRole('button', { name: '加载音频', exact: true }).click();
      await page.getByRole('alert').filter({ hasText: '未获此文档关联授权' }).waitFor();
      await loadAndPlayInlineMedia(page, 'audio');
    });
    await check('03-video', async () => {
      await loadAndPlayInlineMedia(page, 'video');
    });
    await check('04-release-on-mode-change', async () => {
      const urls = await page.locator('audio,video').evaluateAll(elements => elements.map(element => element.src));
      await selectMarkdownDisplay(page, '源码');
      assert.equal(await page.locator('audio,video').count(), 0);
      assert.ok(await page.evaluate(expected => expected.every(url => window.mediaEvidence.revoked.includes(url)), urls));
      assert.equal(await page.evaluate(() => window.editorAcceptance.store.getState().session.draft.content.source), fixture);
    });
    await check('05-narrow-reading', async () => {
      await page.setViewportSize({ width: 500, height: 815 });
      await selectMarkdownDisplay(page, '阅读预览');
      const player = await loadAndPlayInlineMedia(page, 'video');
      await player.scrollIntoViewIfNeeded();
      assert.ok(await player.evaluate(el => el.getBoundingClientRect().right <= innerWidth));
    });
  });
} finally {
  fs.writeFileSync(path.join(out, 'checks.json'), JSON.stringify(checks, null, 2));
  await server.close();
}
console.log(`${checks.length} browser media checks passed; evidence: ${out}`);
