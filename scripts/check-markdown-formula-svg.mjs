import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { build, preview } from 'vite';
import { cherryWorkbenchEntry } from './cherry-workbench-fixture.mjs';
import { cherryWorkbenchHtml } from './cherry-workbench-source.mjs';
import { withCherryTestBrowser } from './cherry-test-browser.mjs';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';

import { portableFormulaFixture as fixture } from './cherry-formula-fixture.mjs';

const out = path.resolve(`docs/audit/markdown-formula-svg-${Date.now()}`);
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'index.html'), cherryWorkbenchHtml);
fs.writeFileSync(path.join(out, 'editor.tsx'), cherryWorkbenchEntry(fixture, { title: true, switchDocuments: true }));
const index = path.join(out, 'index.html');
const site = path.join(out, 'site');
// Bundle the fixture to verify the real production chunks and CSP, not dev optimizer behavior.
const config = JSON.parse(fs.readFileSync('src-tauri/tauri.conf.json', 'utf8'));
await build({ build: { outDir: site, copyPublicDir: false, rolldownOptions: { input: index } } });
const server = await preview({ build: { outDir: site }, preview: {
  host: '127.0.0.1', port: 0, headers: { 'Content-Security-Policy': config.app.security.csp },
} });
const checks = [];
const evidence = {};
const check = (label, value) => { assert.ok(value, label); checks.push(label); };
try {
  const address = new URL(path.relative(process.cwd(), index).split(path.sep).join('/'), server.resolvedUrls.local[0]).href;
  await withCherryTestBrowser({ out, address }, exercise);
} finally {
  fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ checks, ...evidence }, null, 2));
  await new Promise(resolve => server.httpServer.close(resolve));
  console.log(`${checks.length} portable SVG checks; evidence: ${out}`);
}

async function exercise({ page, address, screenshot }) {
  await page.addInitScript(() => {
    window.record = { value: 'preserved', attempted: 0, committed: 0, rejected: 0 };
    Object.defineProperty(navigator, 'clipboard', { value: { async write([item]) {
      window.record.attempted++;
      try {
        if (window.rejectClipboard) throw new DOMException('Test denial', 'NotAllowedError');
        window.record.value = await (await item.getType('text/plain')).text();
        window.record.committed++;
      } catch (error) { window.record.rejected++; throw error; }
    } } });
  });
  const requests = [];
  page.on('request', request => requests.push(request.url()));
  evidence.requests = requests;
  const state = () => page.evaluate(() => {
    const { draft, session } = window.editorAcceptance.store.getState();
    return [draft.content.source, session.sessionId, session.localVersion, session.baseRevision];
  });
  const record = () => page.evaluate(() => window.record);
  const formulas = page.getByRole('button', { name: /^公式操作：/u });
  const menu = page.getByRole('group', { name: '公式操作', exact: true });
  const codeGroup = menu.getByRole('button', { name: '输出代码' });
  const imageGroup = menu.getByRole('button', { name: '输出图片' });
  const copy = menu.getByRole('button', { name: 'svgcode', exact: true });
  const download = menu.getByRole('button', { name: 'svg', exact: true });
  const feedback = index => formulas.nth(index).locator('..').getByRole('status');
  const fontRequest = url => url.endsWith('.woffpack');
  const choose = async (index, group) => {
    const button = formulas.nth(index);
    await button.scrollIntoViewIfNeeded();
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await button.click(); await group.hover();
  };

  await page.setViewportSize({ width: 1200, height: 760 });
  await page.goto(address);
  await formulas.nth(3).waitFor();
  const initial = await state();
  check('preview did not load vectors or CJK font', !requests.some(url => url.includes('/markdownFormulaSvg-') || fontRequest(url)));
  await choose(0, codeGroup);
  assert.deepEqual(await menu.locator('.formula-utils-code-submenu button').allTextContents(), ['latex', 'html', 'svgcode']);
  await screenshot('01-split-code');
  await copy.click();
  await menu.waitFor({ state: 'hidden' });
  const ascii = (await record()).value;
  check('math-only SVG does not fetch the CJK font', ascii.startsWith('<svg') && !requests.some(fontRequest));
  evidence.ascii = await inspectSvg(page, ascii);

  let markFont, releaseFont;
  const fontStarted = new Promise(resolve => { markFont = resolve; });
  const gate = new Promise(resolve => { releaseFont = resolve; });
  const fontRoute = url => fontRequest(url.href);
  await page.route(fontRoute, async route => { markFont(); await gate; await route.continue(); });
  await choose(1, codeGroup);
  await copy.click();
  let timer;
  try {
    await Promise.race([fontStarted, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Font did not start')), 8_000); })]);
    check('cold SVG reports actual work', await menu.getAttribute('aria-busy') === 'true' && (await feedback(1).textContent()).includes('正在生成'));
    await screenshot('02-pending');
    await page.evaluate(() => window.editorAcceptance.flushSync(() => { window.editorAcceptance.openOther(); }));
    await menu.waitFor({ state: 'hidden' });
  } finally { clearTimeout(timer); releaseFont(); }
  await page.waitForFunction(() => window.record.rejected === 1);
  check('switching document during delayed generation never commits old SVG', (await record()).value === ascii);
  await page.unroute(fontRoute);
  // The fixture provides a second note; reload the synthetic session to restore the source.
  await page.reload();
  await formulas.nth(3).waitFor();
  const before = await state();
  assert.equal(before[0], initial[0]);

  await choose(1, imageGroup);
  assert.deepEqual(await menu.locator('.formula-utils-img-submenu button').allTextContents(), ['svg', 'png', 'jpg']);
  await screenshot('03-split-image');
  const [file] = await Promise.all([page.waitForEvent('download'), download.click()]);
  assert.equal(file.suggestedFilename(), 'formula.svg');
  const saved = path.join(out, 'formula.svg');
  await file.saveAs(saved);
  const xml = fs.readFileSync(saved, 'utf8');
  await menu.waitFor({ state: 'hidden' });
  const reopened = await inspectSvg(page, xml);
  evidence.outlined = reopened;
  check('simplified, traditional and rare Han characters render as visible non-clipped paths', reopened.paths > 18 && reopened.paint > 150);
  check('portable file does not contain original annotation or font references', !/中文|龘|font-family|data-mml-node/u.test(xml));

  await selectMarkdownDisplay(page, '阅读预览');
  await page.setViewportSize({ width: 410, height: 420 });
  await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
  await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' });
  await formulas.nth(1).focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  check('reading mode keyboard reaches svgcode in a narrow high contrast window', await copy.evaluate(node => node === document.activeElement));
  await screenshot('04-reading-keyboard');
  await page.keyboard.press('Enter');
  await menu.waitFor({ state: 'hidden' });
  check('copy uses exactly the same SVG as download across modes', (await record()).value === xml);
  check('keyboard focus comes back to the selected formula', await formulas.nth(1).evaluate(node => node === document.activeElement));

  await page.setViewportSize({ width: 1200, height: 760 });
  await choose(2, codeGroup);
  await copy.click();
  await feedback(2).filter({ hasText: /无法转成便携路径.*U\+20BB7/u }).waitFor();
  check('uncovered Han reports its codepoint and preserves clipboard', await menu.isVisible() && (await record()).value === xml);
  await screenshot('05-missing-character');
  await page.keyboard.press('Escape');

  await choose(3, imageGroup);
  let unexpectedDownload = false;
  page.once('download', () => { unexpectedDownload = true; });
  await download.click();
  await feedback(3).filter({ hasText: /SVG 生成或输出失败/u }).waitFor();
  check('untrusted formula does not download or make an external request', !unexpectedDownload && !requests.some(url => url.includes('example.invalid')));
  await page.keyboard.press('Escape');

  await page.evaluate(() => { window.rejectClipboard = true; });
  await choose(0, codeGroup);
  await copy.click();
  await feedback(0).filter({ hasText: /可重试/u }).waitFor();
  check('clipboard denial keeps the previous payload and input state', await menu.isVisible() && (await record()).value === xml);
  await page.evaluate(() => { window.rejectClipboard = false; });
  await copy.click();
  await menu.waitFor({ state: 'hidden' });
  check('explicit retry succeeds without resetting the note', (await record()).value === ascii);
  assert.deepEqual(await state(), before);
  check('all requested resources were same-origin or local blobs', requests.every(url => url.startsWith('blob:') || new URL(url).origin === new URL(address).origin));
}

async function inspectSvg(page, xml) {
  const result = await page.evaluate(async xml => {
    const svg = new DOMParser().parseFromString(xml, 'image/svg+xml');
    const rejected = !!svg.querySelector('parsererror,text,image,use,style,foreignObject,[href],[font-family]');
    const url = URL.createObjectURL(new Blob([xml], { type: 'image/svg+xml' }));
    try {
      const image = new Image(); image.src = url; await image.decode();
      const canvas = document.createElement('canvas');
      const w = canvas.width = image.naturalWidth * 3, h = canvas.height = image.naturalHeight * 3;
      const context = canvas.getContext('2d'); context.drawImage(image, 0, 0, w, h);
      const data = context.getImageData(0, 0, w, h).data;
      let paint = 0, edge = 0;
      for (let i = 3; i < data.length; i += 4) if (data[i] > 8) {
        paint++;
        const pixel = (i - 3) / 4, x = pixel % w, y = (pixel - x) / w;
        if (x === 0 || y === 0 || x === w - 1 || y === h - 1) edge++;
      }
      return { rejected, paths: svg.querySelectorAll('path').length, paint, edge, w, h };
    } finally { URL.revokeObjectURL(url); }
  }, xml);
  assert.ok(!result.rejected && result.paths > 0 && result.paint > 0 && result.edge === 0, JSON.stringify(result));
  return result;
}
