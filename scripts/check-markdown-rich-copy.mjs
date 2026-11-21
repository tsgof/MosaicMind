import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createServer } from 'vite';
import { richCopyFixture } from './cherry-rich-copy-fixture.mjs';
import { cherryWorkbenchEntry } from './cherry-workbench-fixture.mjs';
import { cherryWorkbenchHtml } from './cherry-workbench-source.mjs';
import { withCherryTestBrowser } from './cherry-test-browser.mjs';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';

const out = path.resolve(`docs/audit/cherry-rich-copy-${Date.now()}`);
const negative = process.argv.includes('--negative-no-html');
fs.mkdirSync(out, { recursive: true });
const index = path.join(out, 'index.html');
fs.writeFileSync(index, cherryWorkbenchHtml);
fs.writeFileSync(path.join(out, 'editor.tsx'), cherryWorkbenchEntry(richCopyFixture, { title: true, writing: true }));
const server = await createServer({ optimizeDeps: { entries: [index] }, server: {
  host: '127.0.0.1', port: 19888, strictPort: true, hmr: false, watch: { ignored: ['**/src-tauri/**', '**/docs/audit/**'] },
} });
const checks = [];
const check = (name, actual) => { assert.ok(actual, name); checks.push(name); };
try {
  await server.listen();
  const address = `http://127.0.0.1:19888/${path.relative(process.cwd(), index).split(path.sep).join('/')}?layout=writing`;
  await withCherryTestBrowser({ out, address }, exercise);
} finally {
  fs.writeFileSync(path.join(out, 'checks.json'), JSON.stringify({ negative, checks }, null, 2));
  await server.close();
  console.log(`${checks.length} checks; evidence: ${out}`);
}

async function exercise({ page, address, screenshot }) {
  const external = [];
  page.on('request', req => { if (new URL(req.url()).hostname === 'example.test') external.push(req.url()); });
  if (negative) await page.route(/\/src\/services\/markdownRichClipboard\.ts(?:\?.*)?$/u, async route => {
    const response = await route.fetch();
    const code = await response.text();
    const htmlItem = /["']text\/html["']:\s*html,?/u;
    assert.match(code, htmlItem);
    await route.fulfill({ response, body: code.replace(htmlItem, '') });
  });
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(address).origin });
  await page.setViewportSize({ width: 1200, height: 710 });
  await page.goto(address);
  await page.evaluate(() => document.documentElement.dataset.theme = 'light');
  await page.locator('.markdown-preview-body h1').waitFor();
  const button = page.getByRole('button', { name: '复制整篇为富文本' });
  const copied = page.locator('.markdown-rich-copy-status').getByText('富文本已复制', { exact: true }).or(page.getByText('富文本已复制', { exact: true }));
  const snapshot = () => page.evaluate(() => {
    const app = window.editorAcceptance, state = app.store.getState();
    return { source: state.draft.content.source, version: state.session.localVersion, session: state.session.sessionId,
      selection: app.view().state.selection.toJSON(), saveStatus: state.saveStatus };
  });
  const read = () => page.evaluate(async () => {
    const [item] = await navigator.clipboard.read();
    const get = async type => item.types.includes(type) ? (await (await item.getType(type)).text()).replaceAll('\r\n', '\n') : null;
    return { mime: item.types, html: await get('text/html'), plain: await get('text/plain') };
  });
  const setSource = source => page.evaluate(source => {
    const v = window.editorAcceptance.view();
    v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: source } });
  }, source);
  await page.evaluate(() => {
    const v = window.editorAcceptance.view();
    v.dispatch({ selection: { anchor: 2, head: 7 } }); v.focus();
  });
  const before = await snapshot();
  await screenshot('split-initial');
  await button.click();
  await copied.waitFor({ state: 'attached' });
  const data = await read();
  check('one clipboard item contains both HTML and original Markdown', data.mime.includes('text/html') && data.mime.includes('text/plain') && data.plain === richCopyFixture);
  assert.deepEqual(await snapshot(), before);
  checks.push('explicit copy leaves selection, version, save status and draft untouched');
  await screenshot('split-success');
  fs.writeFileSync(path.join(out, 'clipboard.html'), data.html);
  fs.writeFileSync(path.join(out, 'clipboard.md'), data.plain);

  // Real browser paste targets, separate from MosaicMind.
  await page.evaluate(() => {
    const panel = document.createElement('section');
    panel.id = 'clipboard-paste-test';
    panel.style.cssText = 'position:fixed;inset:10px 12px auto auto;width:min(630px,calc(100vw - 24px));max-height:90vh;overflow:auto;background:white;color:black;border:1px solid #aaa;padding:16px;z-index:1000';
    panel.innerHTML = '<p>富文本粘贴</p><div aria-label="富文本目标" contenteditable="true"></div><p>纯文本粘贴</p><textarea aria-label="纯文本目标" rows="4" style="width:100%"></textarea>';
    document.body.append(panel);
  });
  const rich = page.locator('[contenteditable][aria-label="富文本目标"]');
  await rich.focus();
  await page.keyboard.press('Control+v');
  await rich.locator('h1').waitFor();
  check('real editable paste keeps heading, emphasis, list, table, exact code and good link', await rich.evaluate(node =>
    node.querySelector('h1')?.textContent === '富文本复制' && node.querySelector('strong')?.textContent === '粗体' &&
    node.querySelector('em')?.textContent === '强调' && node.querySelectorAll('ol li').length === 2 &&
    node.querySelector('td[align=right]')?.textContent === '42' &&
    node.querySelector('pre')?.textContent === 'const kept = 1;\n  const second = 2;' &&
    node.querySelector('a')?.href === 'https://example.test/reference'));
  const plain = page.getByRole('textbox', { name: '纯文本目标' });
  await plain.focus();
  await page.keyboard.press('Control+v');
  check('real plain paste preserves original Markdown and trailing LF', await plain.inputValue() === richCopyFixture);
  await screenshot('paste-targets');
  await page.locator('#clipboard-paste-test').evaluate(node => node.remove());

  await selectMarkdownDisplay(page, '源码');
  await page.evaluate(() => {
    const v = window.editorAcceptance.view();
    v.dispatch({ selection: { anchor: 2, head: 7 } }); v.focus();
  });
  await page.keyboard.press('Control+c');
  check('ordinary Ctrl+C copies only the selected source', (await read()).plain === richCopyFixture.slice(2, 7));

  const asset = 'mosaicmind-asset://123e4567-e89b-42d3-a456-426614174000';
  const newer = '# 当前未保存正文\n\n![外图](https://example.test/never-load.png) ![受管图](' + asset + ') [附件](' + asset + ')\n\n' +
    '[危险](javascript:never) [本机](file:///C:/w03-private.txt)\n\n<img src="https://example.test/never-raw.png" onerror="never()">\n';
  await setSource(newer);
  await button.press('Enter');
  await copied.waitFor({ state: 'attached' });
  const safe = await read();
  check('source-only keyboard copy uses the new unsaved draft, not a stale preview cache', safe.plain === newer && safe.html.includes('当前未保存正文'));
  const clean = await page.evaluate(html => {
    const body = new DOMParser().parseFromString(html, 'text/html').body;
    return !body.querySelector('img, iframe, script, input, style, [data-source-start], [src], [onerror]') &&
      [...body.querySelectorAll('a')].every(node => !/^(?:file:|javascript:|mosaicmind-)/u.test(node.getAttribute('href'))) &&
      body.textContent.includes('[图片：外图]') && body.textContent.includes('[图片：受管图]');
  }, safe.html);
  check('HTML has safe labels, no resource tokens, and no network activity', clean && !safe.html.includes(asset) && external.length === 0);

  // Delay the platform's write to verify the button guards a single operation
  // and an edit during that operation cannot mix the two representations.
  await page.evaluate(() => {
    const actual = navigator.clipboard.write.bind(navigator.clipboard);
    window.writeCalls = 0;
    Object.defineProperty(navigator.clipboard, 'write', { configurable: true, value: items => {
      window.writeCalls++;
      return new Promise(resolve => { window.releaseRichCopy = resolve; }).then(() => actual(items));
    } });
  });
  await button.press('Enter');
  await page.waitForFunction(() => window.writeCalls === 1);
  check('while clipboard write is pending, spinner is real and control is focused', await button.getAttribute('aria-busy') === 'true' &&
    await button.evaluate(node => document.activeElement === node));
  await screenshot('source-loading');
  await page.keyboard.press('Enter');
  assert.equal(await page.evaluate(() => window.writeCalls), 1);
  await setSource('# 后续编辑不得混入该复制\n');
  await page.evaluate(() => window.releaseRichCopy());
  await copied.waitFor({ state: 'attached' });
  const fixed = await read();
  check('pending write is single-flight and both representations use the click snapshot', fixed.plain === newer &&
    !fixed.html.includes('后续编辑不得混入') && fixed.html.includes('当前未保存正文'));
  await page.evaluate(() => Reflect.deleteProperty(navigator.clipboard, 'write'));

  await page.evaluate(async () => {
    await navigator.clipboard.writeText('W03 sentinel');
    Object.defineProperty(navigator.clipboard, 'write', { configurable: true, value: () => Promise.reject(new DOMException('denied by OS', 'NotAllowedError')) });
  });
  await button.click();
  await page.getByText(/富文本复制失败.*可重试/u).waitFor();
  check('OS denial is retryable, does not overwrite clipboard, and does not claim success', (await read()).plain === 'W03 sentinel' &&
    await copied.count() === 0 && await button.getAttribute('aria-busy') === 'false');
  await screenshot('denied');
  await page.evaluate(() => Reflect.deleteProperty(navigator.clipboard, 'write'));
  await button.click();
  await copied.waitFor({ state: 'attached' });
  check('retry performs a real new copy using the latest source', (await read()).plain === '# 后续编辑不得混入该复制\n');

  await page.setViewportSize({ width: 760, height: 620 });
  await page.evaluate(() => document.documentElement.dataset.theme = 'dark');
  await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' });
  await selectMarkdownDisplay(page, '即时编辑');
  check('action remains reachable in narrow live mode and no whole-window overflow appears', await button.isVisible() &&
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await screenshot('live-forced-colors');
  await selectMarkdownDisplay(page, '阅读预览');
  check('selected upstream top-toolbar configuration is absent in reading mode', await button.count() === 0);
}
