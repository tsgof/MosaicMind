import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createServer } from 'vite';
import { withCherryTestBrowser } from './cherry-test-browser.mjs';
import { cherryWorkbenchEntry } from './cherry-workbench-fixture.mjs';
import { cherryWorkbenchHtml } from './cherry-workbench-source.mjs';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';
import { typewriterFixture as fixture } from './cherry-typewriter-fixture.mjs';

const out = path.resolve(`docs/audit/markdown-typewriter-${Date.now()}`);
fs.mkdirSync(out, { recursive: true });
const index = path.join(out, 'index.html');
fs.writeFileSync(index, cherryWorkbenchHtml);
fs.writeFileSync(path.join(out, 'editor.tsx'), cherryWorkbenchEntry(fixture, { writing: true }));
const server = await createServer({ optimizeDeps: { entries: [index] }, server: {
  host: '127.0.0.1', port: 0, hmr: false, watch: { ignored: ['**/src-tauri/**', '**/docs/audit/**'] },
} });
const checks = [];
try {
  await server.listen();
  const address = `http://127.0.0.1:${server.httpServer.address().port}/${path.relative(process.cwd(), index).split(path.sep).join('/')}?layout=writing`;
  await withCherryTestBrowser({ out, address }, exercise);
} finally {
  fs.writeFileSync(path.join(out, 'checks.json'), JSON.stringify(checks, null, 2));
  await server.close();
}
console.log(`${checks.length} typewriter checks; evidence: ${out}`);

async function exercise({ page, address, screenshot }) {
  page.setDefaultTimeout(7000);
  if (process.argv.includes('--negative-disable-anchor')) await page.route(/\/src\/editor\/cherry\/useMarkdownTypewriter\.ts(?:\?.*)?$/u, async route => {
    const response = await route.fetch(), body = await response.text();
    const marker = /scroller\.scrollTo\(\{\s*top:\s*desired,\s*behavior:\s*['"]instant['"]\s*\}\);?/u;
    assert.match(body, marker, 'expected the anchor implementation in the built module');
    await route.fulfill({ response, body: body.replace(marker, 'void desired;') });
  });
  await page.setViewportSize({ width: 1200, height: 700 });
  const source = page.locator('.markdown-source');
  const typewriter = '.markdown-source[data-markdown-typewriter]';
  const preview = page.locator('.markdown-preview-pane');
  const appearance = page.getByRole('button', { name: '页面与阅读', exact: true });
  const checkbox = page.getByRole('checkbox', { name: '打字机模式' });
  const frames = (n = 4) => page.evaluate(n => new Promise(resolve => {
    const step = () => { if (n-- <= 0) resolve(); else requestAnimationFrame(step); }; step();
  }), n);
  const mode = name => selectMarkdownDisplay(page, name);
  const shot = async (input, name) => { await frames(); await screenshot(`${input}-${name}`); };
  const read = () => page.evaluate(async () => {
    const { view, store } = window.editorAcceptance, v = view();
    const native = v.dom.querySelector('.markdown-native-input');
    const scroller = native && !v.dom.classList.contains('cm-native-live') ? native : v.scrollDOM, host = scroller.closest('.markdown-source');
    const pos = v.state.selection.main.head;
    const local = native ? pos - Number(native.dataset.sourceFrom) : pos;
    const rect = native ? (await import('/src/editor/nativeMarkdownNavigation.ts')).withNativeTextGeometry(native, at => at(local, local + 1)) : v.coordsAtPos(pos);
    const { session } = store.getState();
    return { top: scroller.scrollTop, y: rect ? ((rect.top + rect.bottom) / 2 - scroller.getBoundingClientRect().top) / scroller.clientHeight : null,
      source: session.draft.content.source, version: session.localVersion, pos,
      preview: document.querySelector('.markdown-preview-pane')?.scrollTop ?? 0,
      pad: host ? parseFloat(host.style.getPropertyValue('--typewriter-before')) || 0 : 0 };
  });
  const anchored = async (reason) => {
    // Wait for the existing CM reveal, native selection and any queued scroll events.
    await frames(7);
    const state = await read();
    assert.ok(state.y !== null && Math.abs(state.y - .4) < .025, `${reason}: ${JSON.stringify({ y: state.y, top: state.top, pos: state.pos, pad: state.pad })}`);
    return state;
  };
  const position = (value, after = false) => page.evaluate(({ value, after }) => {
    const view = window.editorAcceptance.view();
    const at = view.state.doc.toString().indexOf(value) + (after ? value.length : 0);
    view.dispatch({ selection: { anchor: at }, scrollIntoView: true });
    const input = view.dom.querySelector('.markdown-native-input');
    if (input) input.focus({ preventScroll: true }); else view.focus();
  }, { value, after });
  const toggle = async (expectOn) => {
    await appearance.click();
    assert.equal(await checkbox.isChecked(), !expectOn);
    await checkbox.click();
    assert.equal(await checkbox.isChecked(), expectOn);
    await appearance.click();
    await frames();
  };
  for (const inputMode of ['standard', 'compatible']) {
    await page.goto(address);
    await page.waitForFunction(() => !!window.editorAcceptance?.view());
    await page.evaluate(async mode => { await window.editorAcceptance.settings.getState().change({ inputMode: mode, sync: false }); }, inputMode);
    const input = source.locator(inputMode === 'compatible' ? '.markdown-native-input' : '.cm-content');
    await input.waitFor();
    assert.equal(await page.locator(typewriter).count(), 0);
    await mode('源码');
    await input.press('Control+Home');
    await toggle(true);
    assert.equal(await page.locator(typewriter).count(), 1);
    await input.press('Control+Home');
    assert.equal((await anchored('first row')).pos, 0);
    await shot(inputMode, '01-first');
    await input.press('Control+End');
    assert.equal((await anchored('last row')).pos, fixture.length);
    await shot(inputMode, '02-last');
    checks.push(`${inputMode}: default off, real settings toggle; first and last rows anchor at 40%`);

    await page.setViewportSize({ width: 640, height: 560 });
    await page.evaluate(() => document.documentElement.dataset.theme = 'dark');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await frames(7);
    await position('Marker 10:'); await input.press('ArrowRight');
    const start = await anchored('soft wrap start');
    await position('A soft wrapped paragraph. '.repeat(12), true); await input.press('ArrowLeft');
    const end = await anchored('soft wrap end');
    assert.ok(end.top > start.top + 20);
    await shot(inputMode, '03-wrap-dark');
    const bounds = await source.locator('.cm-scroller').boundingBox();
    const viewBox = await source.boundingBox();
    await page.mouse.move(Math.max(bounds?.x ?? viewBox.x, viewBox.x) + 24, viewBox.y + 130);
    await page.mouse.wheel(0, 230);
    await frames(12);
    const away = await read();
    assert.ok(Math.abs(away.top - end.top) > 100, `${inputMode}: wheel did not scroll (${end.top} → ${away.top})`);
    await frames(10);
    assert.equal((await read()).top, away.top);
    await input.press('ArrowRight');
    await anchored('next arrow after wheel');
    await input.press('z');
    assert.equal((await anchored('typed')).source.length, fixture.length + 1);
    await input.press('Control+z');
    assert.equal((await anchored('undo')).source, fixture);
    checks.push(`${inputMode}: caret's soft-wrapped row anchors; wheel stays away until real input, typing and undo`);

    await page.getByRole('button', { name: '查找替换', exact: true }).click();
    const find = page.getByRole('textbox', { name: '查找文本' });
    await find.fill('Final synthetic row.'); await find.press('Enter');
    await frames(8);
    const found = await read();
    assert.ok(found.pos >= fixture.lastIndexOf('Final synthetic row.'), `${inputMode}: search did not jump`);
    assert.ok(found.y === null || Math.abs(found.y - .4) > .06, `${inputMode}: search was unexpectedly re-anchored`);
    await shot(inputMode, '04-search');
    await find.press('Escape');
    await frames(8);
    const afterSearch = await read();
    assert.ok(Math.abs(afterSearch.top - found.top) < 5);
    const beforeComposition = await read();
    await input.dispatchEvent('compositionstart', { data: '' });
    await input.dispatchEvent('keydown', { key: 'ArrowDown', isComposing: true, keyCode: 229, bubbles: true });
    await frames(8);
    assert.equal((await read()).top, beforeComposition.top);
    await input.dispatchEvent('compositionend', { data: '' });
    await frames();
    assert.equal((await read()).source, fixture);
    const outline = page.getByRole('button', { name: '展开文档目录', exact: true });
    if (!(await outline.isVisible())) await page.getByRole('button', { name: '展开快速导航', exact: true }).click();
    await outline.click();
    await page.getByRole('navigation', { name: '当前文档目录' }).getByRole('button', { name: 'Section 04', exact: true }).click();
    await frames(8);
    const located = await read();
    assert.equal(located.pos, fixture.indexOf('## Section 04'));
    assert.ok(located.y === null || Math.abs(located.y - .4) > .06, `${inputMode}: directory jump was unexpectedly re-anchored`);
    const closeOutline = page.getByRole('button', { name: '收起文档目录', exact: true });
    if (await closeOutline.isVisible()) await closeOutline.click();
    checks.push(`${inputMode}: source search, Escape, synthetic IME, and directory jump are not re-anchored`);

    await position('Marker 15:'); await input.press('ArrowRight');
    const beforeRead = await anchored('before reading');
    await mode('阅读预览');
    assert.equal(await page.locator(typewriter).count(), 0);
    await page.getByRole('button', { name: '继续写作' }).click();
    await frames(12);
    const returned = await read();
    assert.equal(returned.pos, beforeRead.pos);
    assert.ok(Math.abs(returned.top - beforeRead.top) < 30, `${inputMode}: reading return ${returned.top} vs ${beforeRead.top}`);
    await mode('即时编辑');
    assert.equal(await page.locator(typewriter).count(), 0);
    assert.equal((await read()).source, fixture);
    await mode('分栏');
    await page.setViewportSize({ width: 1200, height: 700 });
    await page.evaluate(async () => { document.documentElement.dataset.theme = 'light'; await window.editorAcceptance.settings.getState().change({ sync: true }); });
    await preview.getByRole('heading', { name: 'Section 15' }).waitFor();
    await input.press('Control+End');
    const split = await anchored('split last row');
    assert.ok(split.preview > 0);
    const pane = await preview.boundingBox();
    await page.mouse.move(pane.x + 80, pane.y + 100);
    await page.mouse.wheel(0, -540);
    await frames(14);
    const synced = await read();
    assert.ok(Math.abs(synced.top - split.top) > 90, `${inputMode}: preview scroll did not move source`);
    await frames(8);
    assert.equal((await read()).top, synced.top);
    await shot(inputMode, '05-split-sync');
    await toggle(false);
    assert.equal(await page.locator(typewriter).count(), 0);
    assert.equal((await read()).source, fixture);
    checks.push(`${inputMode}: reading return, opt-out, immediate mode and split scroll ownership`);
  }
}
