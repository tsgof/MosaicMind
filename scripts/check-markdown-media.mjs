import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createServer } from 'vite';
import { withCherryTestBrowser } from './cherry-test-browser.mjs';
import { cherryWorkbenchEntry } from './cherry-workbench-fixture.mjs';
import { cherryWorkbenchHtml } from './cherry-workbench-source.mjs';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';
import { cherryVideoFixture, loadAndPlayInlineMedia, makeInlineMediaFiles, makeInlineVideoPoster } from './markdown-media-fixtures.mjs';

const out = path.resolve(`docs/audit/markdown-inline-media-${Date.now()}`);
fs.mkdirSync(out, { recursive: true });
const media = makeInlineMediaFiles(out).map((file, i) => ({ ...file, id: `11111111-1111-4111-8111-00000000000${i}` }));
const [audio, video] = media;
const posters = ['0x234766', '0xbf7651'].map((color, i) => ({ ...makeInlineVideoPoster(out, color), id: `11111111-1111-4111-8111-00000000001${i}` }));
const foreign = '99999999-9999-4999-8999-999999999999';
const link = ({ name, id, mime }) => `[${name}](mosaicmind-resource:${id} "mosaicmind:media:${mime}")`;
const fixture = ['# 正文媒体', '', link(audio), '', link(video), '', cherryVideoFixture.source, '', '<video src="https://example.invalid/a.mp4" autoplay></video>', '', '[普通链接](https://example.invalid/a.mp4 "mosaicmind:media:video/mp4")', '', link({ name: '未获授权.wav', id: foreign, mime: audio.mime }), ...posters.flatMap(({ name, id }) => ['', `![${name}](mosaicmind-resource:${id})`])].join('\n');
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
      const revoked = [], requests = [], imageRequests = [];
      window.mediaEvidence = { revoked, requests, imageRequests };
      const revoke = URL.revokeObjectURL;
      URL.revokeObjectURL = url => { revoked.push(url); revoke(url); };
      window.__TAURI_INTERNALS__ = { invoke: async (command, request) => {
        if (command === 'read_document_resource') {
          imageRequests.push(request);
          const image = files.find(item => item.id === request.id && item.mime === 'image/png');
          if (!image || request.noteId !== window.editorAcceptance.store.getState().session.noteId) throw new Error('封面未获授权');
          return { name: image.name, mime: image.mime, bytes: Array.from(atob(image.data), character => character.charCodeAt(0)) };
        }
        if (command !== 'read_document_media') throw new Error('Unexpected isolated browser IPC ' + command);
        requests.push(request);
        const file = files.find(item => item.id === request.id && item.mime === request.mime);
        if (!file || request.noteId !== window.editorAcceptance.store.getState().session.noteId) throw new Error('资源缺失或未获此文档关联授权');
        return Uint8Array.from(atob(file.data), c => c.charCodeAt(0)).buffer;
      } };
    }, [...media, ...posters].map(({ id, mime, bytes, name }) => ({ id, mime, name, data: bytes.toString('base64') })));
    await page.setViewportSize({ width: 1200, height: 900 });
    const externalRequests = [];
    page.on('request', request => {
      if (new URL(request.url()).origin === cherryVideoFixture.origin) externalRequests.push(request.url());
    });
    await page.goto(address);
    await page.waitForFunction(() => !!window.editorAcceptance?.view());
    await selectMarkdownDisplay(page, '分栏');
    const check = async (name, run) => { await run(); checks.push(name); await screenshot(name); };
    await check('01-no-auto-read', async () => {
      await page.getByRole('button', { name: '加载视频', exact: true }).waitFor();
      assert.equal(await page.locator('audio,video').count(), 0);
      assert.equal(await page.locator('.markdown-inline-media').filter({ has: page.getByRole('button', { name: /^(?:加载视频|加载音频)$/u }) }).count(), 3);
      await page.getByRole('button', { name: '加载外链视频…', exact: true }).waitFor();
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
    await check('06-cherry-external-video-remains-inert', async () => {
      assert.equal(await page.locator('video').count(), 1);
      assert.equal(await page.locator('video[poster]').count(), 0);
      assert.deepEqual(externalRequests, []);
    });
    const button = name => page.getByRole('button', { name, exact: true });
    const cover = page.locator('img.markdown-video-cover');
    const currentSource = () => page.evaluate(() => window.editorAcceptance.store.getState().session.draft.content.source);
    const marked = id => fixture.replace('"mosaicmind:media:video/mp4"', `"mosaicmind:media:video/mp4 poster=mosaicmind-resource:${id}"`);
    const stableSource = expected => page.waitForFunction(source => window.editorAcceptance.store.getState().session.draft.content.source === source, expected);
    const ensurePoster = async () => {
      await cover.waitFor();
      await cover.evaluate(node => node.decode());
      assert.equal(await cover.evaluate(node => node.naturalWidth), 320);
    };
    const selectCover = async (label, id) => {
      await button(label).press('Enter');
      const chooser = page.getByRole('combobox', { name: '选择文内图片' });
      await chooser.selectOption(id);
      await button('应用封面').click();
      await stableSource(marked(id));
    };
    await check('07-set-cover-without-video-read', async () => {
      await page.setViewportSize({ width: 1200, height: 900 });
      await selectMarkdownDisplay(page, '分栏');
      await button('关闭播放器').click();
      const before = await page.evaluate(() => window.mediaEvidence.requests.length);
      await selectCover('设置视频封面', posters[0].id);
      await ensurePoster();
      assert.equal(await page.locator('video').count(), 0);
      assert.equal(await page.evaluate(() => window.mediaEvidence.requests.length), before);
    });
    await check('08-replace-cover-and-undo-only-that-edit', async () => {
      await selectCover('更换视频封面', posters[1].id);
      await ensurePoster();
      await page.locator('.cm-content').press('Control+z');
      await stableSource(marked(posters[0].id));
      await ensurePoster();
    });
    const withoutCatalog = source => source.split('\n').filter(line => !line.startsWith('![合成封面-')).join('\n');
    const replaceFixtureSource = source => page.locator('.cm-content').evaluate((el, next) => {
      const view = el.cmTile.root.view;
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: next } });
    }, source);
    await check('09-reading-loads-cover-then-explicit-video', async () => {
      // Test the last poster lease, not the legitimately retained URL from the standalone image.
      await replaceFixtureSource(withoutCatalog(marked(posters[0].id)));
      const before = await page.evaluate(() => window.mediaEvidence.requests.length);
      await page.setViewportSize({ width: 500, height: 815 });
      await selectMarkdownDisplay(page, '阅读预览');
      await ensurePoster();
      assert.ok(await cover.evaluate(el => el.getBoundingClientRect().right <= innerWidth));
      assert.equal(await page.getByRole('button', { name: /视频封面/u }).count(), 0);
      assert.equal(await page.locator('video').count(), 0);
      assert.equal(await page.evaluate(() => window.mediaEvidence.requests.length), before);
      await screenshot('09a-narrow-readonly-cover-before-player');
      const url = await cover.getAttribute('src');
      const player = await loadAndPlayInlineMedia(page, 'video', { play: false });
      assert.equal(await player.getAttribute('poster'), url);
      await selectMarkdownDisplay(page, '源码');
      await page.waitForFunction(url => window.mediaEvidence.revoked.includes(url), url);
    });
    await check('10-remove-cover-preserves-other-source', async () => {
      await page.setViewportSize({ width: 1200, height: 900 });
      await selectMarkdownDisplay(page, '分栏');
      await button('更换视频封面').press('Enter');
      await button('移除封面').click();
      await stableSource(withoutCatalog(fixture));
      await cover.waitFor({ state: 'detached' });
      assert.equal(await currentSource(), withoutCatalog(fixture));
    });
    await check('11-unavailable-cover-does-not-block-video', async () => {
      await replaceFixtureSource(marked(foreign));
      await page.getByText('封面不可用，仍可加载视频。').waitFor();
      assert.equal(await cover.count(), 0);
      await loadAndPlayInlineMedia(page, 'video');
      assert.deepEqual(externalRequests, []);
    });
    await check('12-forced-colors-keyboard-cancel', async () => {
      await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' });
      const before = await currentSource();
      const trigger = button('更换视频封面');
      await trigger.press('Enter');
      const chooser = page.getByRole('combobox', { name: '选择文内图片' });
      assert.equal(await chooser.evaluate(el => document.activeElement === el), true);
      await screenshot('12a-forced-colors-cover-chooser');
      await chooser.press('Escape');
      assert.equal(await trigger.getAttribute('aria-expanded'), 'false');
      assert.equal(await trigger.evaluate(el => document.activeElement === el), true);
      assert.equal(await currentSource(), before);
    });
  });
} finally {
  fs.writeFileSync(path.join(out, 'checks.json'), JSON.stringify(checks, null, 2));
  await server.close();
}
console.log(`${checks.length} browser media checks passed; evidence: ${out}`);
