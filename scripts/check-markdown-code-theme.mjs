import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createServer } from 'vite';
import { withCherryTestBrowser } from './cherry-test-browser.mjs';
import { cherryWorkbenchEntry } from './cherry-workbench-fixture.mjs';
import { cherryWorkbenchHtml } from './cherry-workbench-source.mjs';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';
import { codeThemeFixture } from './cherry-code-theme-fixture.mjs';

const out = path.resolve(`docs/audit/markdown-code-theme-${Date.now()}`);
fs.mkdirSync(out, { recursive: true });
const index = path.join(out, 'index.html');
const fixture = codeThemeFixture + '\n\n    indented code\n';
const entry = cherryWorkbenchEntry(fixture, { writing: true });
const adapter = 'get:async()=>null,set:async()=>undefined';
assert.ok(entry.includes(adapter));
fs.writeFileSync(index, cherryWorkbenchHtml);
fs.writeFileSync(path.join(out, 'editor.tsx'), entry.replace(adapter,
  'get:async key=>JSON.parse(sessionStorage.getItem(key) ?? "null"),set:async(key,value)=>sessionStorage.setItem(key,JSON.stringify(value))'));
const server = await createServer({ optimizeDeps: { entries: [index] }, server: { host: '127.0.0.1', port: 0,
  hmr: false, watch: { ignored: ['**/src-tauri/**', '**/docs/audit/**'] } } });
const checks = [];
try {
  await server.listen();
  const address = `http://127.0.0.1:${server.httpServer.address().port}/${path.relative(process.cwd(), index).split(path.sep).join('/')}?layout=writing`;
  await withCherryTestBrowser({ out, address }, exercise);
} finally {
  fs.writeFileSync(path.join(out, 'checks.json'), JSON.stringify(checks, null, 2));
  await server.close();
}
console.log(`${checks.length} code appearance checks; evidence: ${out}`);

async function exercise({ page, address, screenshot }) {
  page.setDefaultTimeout(6000);
  await page.setViewportSize({ width: 1200, height: 760 });
  await page.goto(address, { timeout: 30000 });
  await selectMarkdownDisplay(page, '分栏');
  await page.evaluate(() => { document.documentElement.dataset.theme = 'light'; });
  const trigger = page.getByRole('button', { name: '代码主题', exact: true });
  const menu = page.getByRole('group', { name: '代码主题选项', exact: true });
  const btn = name => menu.getByRole('button', { name, exact: true });
  const open = () => trigger.click();
  const pick = async name => { await open(); await btn(name).click(); };
  const read = () => page.evaluate(() => {
    const pane = document.querySelector('.markdown-preview-pane');
    const first = pane.querySelector('.preview-code[data-fenced-code]');
    const pre = first.querySelector('pre');
    const style = el => getComputedStyle(el);
    const session = window.editorAcceptance.store.getState().session;
    return { source: session.draft.content.source, version: session.localVersion, bg: style(first).backgroundColor,
      keyword: style(pre.querySelector('.hljs-keyword')).color, code: pre.querySelector('code').textContent,
      outside: ['h1', 'p code', '.preview-code:not([data-fenced-code])'].map(selector => {
        const s = style(pane.querySelector(selector)); return [s.color, s.backgroundColor, s.whiteSpace];
      }), wrap: style(pre).whiteSpace, widths: [pre.clientWidth, pre.scrollWidth],
      numbering: [...pre.querySelectorAll('[data-line]')].map(n => [Number(n.dataset.line), n.offsetHeight, n.offsetTop]) };
  });
  const check = async (name, run) => { await run(); checks.push(name); await screenshot(name); };
  await page.locator('.preview-code .hljs-keyword').first().waitFor();
  const initial = await read();
  await check('01-menu', async () => {
    await open();
    assert.deepEqual(await menu.getByRole('button').allTextContents(), ['自动换行', '跟随工作台', 'light', 'dark', 'one light', 'one dark',
      'vs light', 'vs dark', 'solarized light', 'tomorrow dark', 'okaidia', 'twilight', 'coy']);
    assert.equal(await btn('跟随工作台').getAttribute('aria-pressed'), 'true');
  });
  await page.keyboard.press('Escape');
  const palettes = [['light', '245, 242, 240', '0, 119, 170'], ['dark', '77, 64, 51', '209, 148, 158'],
    ['one light', '250, 250, 250', '166, 38, 164'], ['one dark', '40, 44, 52', '198, 120, 221'],
    ['vs light', '255, 255, 255', '0, 0, 255'], ['vs dark', '30, 30, 30', '86, 156, 214'],
    ['solarized light', '253, 246, 227', '133, 153, 0'], ['tomorrow dark', '45, 45, 45', '204, 153, 205'],
    ['okaidia', '39, 40, 34', '102, 217, 239'], ['twilight', '20, 20, 20', '249, 238, 154'], ['coy', '253, 253, 253', '25, 144, 184']];
  for (const [theme, bg, token] of palettes) await check(`theme-${theme.replaceAll(' ', '-')}`, async () => {
    await pick(theme);
    assert.deepEqual(await read(), { ...initial, bg: `rgb(${bg})`, keyword: `rgb(${token})` });
  });
  await check('02-workspace-restored', async () => { await pick('跟随工作台'); assert.deepEqual(await read(), initial); });
  await pick('one dark');
  await check('03-wrap-numbered', async () => {
    await page.evaluate(() => window.editorAcceptance.settings.getState().change({ codeLineNumbers: true }));
    await pick('自动换行');
    const actual = await read();
    assert.equal(actual.wrap, 'pre-wrap'); assert.equal(actual.code, initial.code);
    assert.equal(actual.widths[0], actual.widths[1]);
    assert.deepEqual(actual.numbering.map(row => row[0]), [1, 2]);
    assert.ok(actual.numbering[0][1] > actual.numbering[1][1]);
    assert.equal(actual.numbering[1][2] - actual.numbering[0][2], actual.numbering[0][1], 'no extra visual row between logical rows');
    assert.equal(actual.version, initial.version);
  });
  await check('04-reload-reading', async () => {
    await page.reload(); await selectMarkdownDisplay(page, '阅读预览');
    await page.locator('.preview-wrapped-code-row').first().waitFor();
    assert.equal((await read()).bg, 'rgb(40, 44, 52)');
    await open(); assert.equal(await btn('自动换行').getAttribute('aria-pressed'), 'true');
    await page.keyboard.press('Escape');
    await selectMarkdownDisplay(page, '即时编辑'); assert.equal(await trigger.count(), 0);
    await selectMarkdownDisplay(page, '阅读预览');
  });
  await check('05-narrow-keyboard', async () => {
    await page.setViewportSize({ width: 520, height: 740 });
    await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
    await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' });
    await trigger.press('Enter'); await menu.waitFor();
    await trigger.press('ArrowDown');
    assert.equal(await btn('自动换行').evaluate(el => el === document.activeElement), true);
    const bounds = await menu.boundingBox();
    assert.ok(bounds && bounds.x >= 0 && bounds.x + bounds.width <= 520 && bounds.y + bounds.height <= 740, JSON.stringify(bounds));
    await screenshot('05-narrow-high-contrast-menu');
    await page.keyboard.press('Escape');
    assert.equal(await trigger.evaluate(el => el === document.activeElement), true);
  });
}
