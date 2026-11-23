import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createServer } from 'vite';
import { withCherryTestBrowser } from './cherry-test-browser.mjs';
import { cherryWorkbenchEntry } from './cherry-workbench-fixture.mjs';
import { cherryWorkbenchHtml } from './cherry-workbench-source.mjs';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';

const fixture = ['Plain text', '', '\t中😀x', '', 'Wrapping sentence. '.repeat(42).trim(), '', 'needle tail'].join('\r\n');
const out = path.resolve(`docs/audit/markdown-cursor-position-${Date.now()}`);
fs.mkdirSync(out, { recursive: true });
const index = path.join(out, 'index.html');
fs.writeFileSync(index, cherryWorkbenchHtml);
fs.writeFileSync(path.join(out, 'editor.tsx'), cherryWorkbenchEntry(fixture, { writing: true, switchDocuments: true }));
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
console.log(`${checks.length} cursor position checks; evidence: ${out}`);

async function exercise({ page, address, screenshot }) {
  page.setDefaultTimeout(8000);
  const indicator = page.locator('.markdown-cursor-position');
  const footer = page.locator('.markdown-editor-footer');
  const position = async (line, column) => await footer.getByText(`行 ${line} · 列 ${column}`, { exact: true }).waitFor();
  const check = async (name, run) => { await run(); checks.push(name); await screenshot(name); };
  const go = (line, column) => page.evaluate(({ line, column }) => {
    const view = window.editorAcceptance.view(), head = view.state.doc.line(line).from + column - 1;
    view.dispatch({ selection: { anchor: head }, scrollIntoView: true });
  }, { line, column });
  const read = () => page.evaluate(() => {
    const { view, store } = window.editorAcceptance, editor = view(), session = store.getState().session;
    const { main, ranges } = editor.state.selection;
    return { anchor: main.anchor, head: main.head, rangeCount: ranges.length,
      source: session.draft.content.source, version: session.localVersion };
  });
  for (const mode of ['standard', 'compatible']) {
    await page.setViewportSize(mode === 'standard' ? { width: 1200, height: 800 } : { width: 410, height: 740 });
    await page.goto(address);
    await page.waitForFunction(() => !!window.editorAcceptance?.view());
    await page.evaluate(async mode => {
      await window.editorAcceptance.settings.getState().change({ inputMode: mode, sync: false });
      document.documentElement.dataset.theme = mode === 'standard' ? 'light' : 'dark';
    }, mode);
    await selectMarkdownDisplay(page, '源码');
    const input = page.locator(mode === 'standard' ? '.markdown-source .cm-content' : '.markdown-native-input');
    await check(`${mode}-01-keyboard`, async () => {
      await position(1, 1);
      const before = await read();
      await input.press('Control+End'); await position(7, 12);
      await input.press('ArrowLeft'); await position(7, 11);
      const after = await read();
      assert.equal(after.source, fixture);
      assert.equal(after.version, before.version);
    });
    await check(`${mode}-02-unicode`, async () => {
      await go(3, 3); await position(3, 3);
      await input.press('ArrowRight'); await position(3, 5);
      await input.press('ArrowRight'); await position(3, 6);
    });
    await check(`${mode}-03-wrap`, async () => {
      await go(5, 3); await position(5, 3);
      const before = await read();
      await input.press('ArrowDown');
      await page.waitForFunction(head => window.editorAcceptance.view().state.selection.main.head > head, before.head);
      const after = await read();
      await position(5, 3 + after.head - before.head);
      assert.equal(after.source, before.source);
    });
    await check(`${mode}-04-search`, async () => {
      await input.press('Control+Home');
      await page.getByRole('button', { name: '查找替换', exact: true }).click();
      const find = page.getByRole('textbox', { name: '查找文本' });
      await find.fill('needle'); await find.press('Enter');
      await position(7, 7);
      await footer.getByText(/选区 6 字符/).waitFor();
      await find.press('Escape');
    });
    await check(`${mode}-05-reverse-selection`, async () => {
      await input.press('Control+End'); await position(7, 12);
      await input.press('Shift+ArrowLeft'); await position(7, 11);
      const selected = await read();
      assert.equal(selected.anchor - selected.head, 1);
      await footer.getByText(/选区 1 字符/).waitFor();
    });
    await check(`${mode}-06-edit-undo`, async () => {
      await input.press('Control+End'); await input.press('Enter'); await position(8, 1);
      await input.press('Control+z'); await position(7, 12);
      assert.equal((await read()).source, fixture);
    });
    await check(`${mode}-07-modes`, async () => {
      await selectMarkdownDisplay(page, '分栏'); await position(7, 12);
      await selectMarkdownDisplay(page, '阅读预览');
      assert.equal(await indicator.count(), 0);
      await selectMarkdownDisplay(page, '即时编辑'); await position(7, 12);
      await input.press('Control+Home'); await position(1, 1);
      await selectMarkdownDisplay(page, '源码'); await position(1, 1);
    });
  }
  await check('compatible-08-narrow-footer', async () => {
    const actualSource = footer.getByText(/源码 .*字符/);
    await actualSource.waitFor();
    await footer.getByText('统计详情', { exact: true }).waitFor();
    assert.equal(await footer.evaluate(el => {
      const current = el.querySelector('.markdown-cursor-position')?.getBoundingClientRect();
      const controls = el.querySelector('.markdown-display-modes')?.getBoundingClientRect();
      return !!current && !!controls && current.right <= controls.left && controls.right <= innerWidth &&
        el.querySelectorAll('.markdown-display-modes button').length === 4;
    }), true);
  });
  await check('compatible-09-document-switch', async () => {
    await go(3, 5); await position(3, 5);
    await page.evaluate(async () => { await window.editorAcceptance.openOther(); });
    await position(1, 1);
    assert.match((await read()).source, /^# Next document/);
  });
  await check('standard-10-multiple-selections', async () => {
    await page.evaluate(async () => {
      const { multiSelect, settings } = window.editorAcceptance;
      await settings.getState().change({ inputMode: 'standard' });
      multiSelect();
    });
    await position(1, 3);
    await footer.getByText(/选区 3 字符/).waitFor();
    assert.equal((await read()).rangeCount, 2);
  });
}
