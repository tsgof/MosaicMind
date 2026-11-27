import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createServer } from 'vite';
import { withCherryTestBrowser } from './cherry-test-browser.mjs';
import { cherryWorkbenchEntry } from './cherry-workbench-fixture.mjs';
import { cherryWorkbenchHtml } from './cherry-workbench-source.mjs';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';
import { openPageEditorOptions } from './page-appearance-controls.mjs';

const repeated = 'The same sentence makes differences in foreground opacity visible.';
const fixture = [...Array(8).fill(repeated), (repeated + ' ').repeat(7).trim(), ...Array(50).fill(repeated)].join('\n');
const out = path.resolve(`docs/audit/markdown-line-focus-${Date.now()}`);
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
console.log(`${checks.length} line focus checks; evidence: ${out}`);

async function exercise({ page, address, screenshot }) {
  page.setDefaultTimeout(8000);
  await page.goto(address);
  await page.waitForFunction(() => !!window.editorAcceptance?.view());
  const settle = () => page.evaluate(async () => {
    for (let i = 0; i < 5; i++) await new Promise(requestAnimationFrame);
  });
  const read = () => page.evaluate(() => {
    const { view, store } = window.editorAcceptance, editor = view();
    const native = editor.dom.querySelector('.markdown-native-input');
    const target = native ?? editor.contentDOM;
    const gutter = editor.dom.querySelector('.cm-gutters');
    const scroller = native && !editor.dom.classList.contains('cm-native-live') ? native : editor.scrollDOM;
    const { anchor, head } = editor.state.selection.main;
    const { draft, localVersion } = store.getState().session;
    return { anchor, head, localVersion, source: draft.content.source, top: scroller.scrollTop,
      band: parseFloat(target.style.getPropertyValue('--markdown-focus-line-start')) + target.getBoundingClientRect().top,
      paint: getComputedStyle(target).maskImage !== 'none',
      gutterPaint: !!gutter && getComputedStyle(gutter).maskImage !== 'none',
      projectedPaint: getComputedStyle(editor.contentDOM).maskImage !== 'none',
      previewPaint: getComputedStyle(document.querySelector('.markdown-preview-pane')).maskImage !== 'none' };
  });
  const scroll = top => page.evaluate(top => {
    const view = window.editorAcceptance.view();
    (view.dom.querySelector('.cm-native-input:not(.cm-native-live) .markdown-native-input') ?? view.scrollDOM).scrollTop = top;
  }, top);
  const check = async (name, run) => { await run(); checks.push(name); await screenshot(name); };
  const positionAtWrap = () => page.evaluate(length => {
    const view = window.editorAcceptance.view();
    view.dispatch({ selection: { anchor: view.state.doc.line(9).from + length }, scrollIntoView: true });
  }, repeated.length * 2);
  const outer = page.getByRole('button', { name: '页面与阅读', exact: true });
  const toggle = page.getByRole('checkbox', { name: '聚焦当前行', exact: true });
  for (const mode of ['standard', 'compatible']) {
    await page.setViewportSize(mode === 'standard' ? { width: 1200, height: 800 } : { width: 520, height: 740 });
    await page.evaluate(async mode => {
      await window.editorAcceptance.settings.getState().change({ inputMode: mode, sync: false, focusWritingLine: false });
      document.documentElement.dataset.theme = mode === 'standard' ? 'light' : 'dark';
    }, mode);
    await selectMarkdownDisplay(page, '源码');
    const input = page.locator(mode === 'standard' ? '.markdown-source .cm-content' : '.markdown-native-input');
    await input.press('Control+Home');
    await input.press('ArrowDown');
    await input.press('ArrowDown');
    await openPageEditorOptions(page);
    await settle();
    const before = await read();
    assert.equal(before.paint, false);
    assert.equal(await toggle.isChecked(), false);
    await screenshot(`${mode}-00-default`);
    await toggle.focus();
    await toggle.press('Space');
    await settle();
    await check(`${mode}-01-toggle`, async () => {
      const after = await read();
      assert.equal(after.paint, true);
      assert.equal(after.gutterPaint, false);
      for (const key of ['anchor', 'head', 'top', 'source', 'localVersion']) assert.equal(after[key], before[key], key);
    });
    await outer.click();
    await check(`${mode}-02-wrapped-row`, async () => {
      await positionAtWrap(); await settle();
      const before = await read();
      await input.press('ArrowDown'); await settle();
      const after = await read();
      assert.equal(before.paint && after.paint, true);
      assert.ok(after.band - before.band > 12, `${before.band} => ${after.band}`);
      assert.ok(after.head > before.head && after.head < fixture.indexOf('\n', before.head), 'same logical line, next visual row');
      assert.equal(after.source, fixture);
    });
    await check(`${mode}-03-selection`, async () => {
      await input.press('Shift+ArrowRight'); await settle();
      const selected = await read();
      assert.notEqual(selected.anchor, selected.head);
      assert.equal(selected.paint, false);
    });
    await check(`${mode}-04-search`, async () => {
      await input.press('ArrowRight'); await settle();
      assert.equal((await read()).paint, true);
      await input.press('Control+f'); await page.locator('.markdown-find').waitFor(); await settle();
      assert.equal((await read()).paint, false);
    });
    await page.keyboard.press('Escape');
    await check(`${mode}-05-split`, async () => {
      if (mode === 'compatible') await page.setViewportSize({ width: 980, height: 740 });
      await selectMarkdownDisplay(page, '分栏');
      await input.press('Control+Home'); await settle();
      assert.equal((await read()).paint, true);
      assert.equal((await read()).previewPaint, false);
    });
    await check(`${mode}-06-high-contrast`, async () => {
      await page.emulateMedia({ forcedColors: 'active' }); await settle();
      assert.equal((await read()).paint, false);
      await page.emulateMedia({ forcedColors: 'none' }); await settle();
      assert.equal((await read()).paint, true);
    });
    await check(`${mode}-07-scroll`, async () => {
      await scroll(700); await settle();
      const away = await read();
      assert.ok(away.top > 600);
      assert.equal(away.paint, false);
      assert.equal(away.head, 0);
      await scroll(0); await settle();
      assert.equal((await read()).paint, true);
    });
    await check(`${mode}-08-composition`, async () => {
      await input.focus();
      await input.dispatchEvent('compositionstart', { bubbles: true });
      await settle();
      assert.equal((await read()).paint, false);
      await input.dispatchEvent('compositionend', { bubbles: true });
      await settle();
      assert.equal((await read()).paint, true);
    });
    await check(`${mode}-09-with-typewriter`, async () => {
      const typewriter = page.getByRole('checkbox', { name: '打字机模式', exact: true });
      await openPageEditorOptions(page);
      await typewriter.check();
      await outer.click();
      await input.press('Control+Home'); await settle();
      assert.equal((await read()).paint, true);
      assert.equal(await page.locator('.markdown-source[data-markdown-typewriter]').count(), 1);
      await openPageEditorOptions(page);
      await typewriter.uncheck();
      await outer.click(); await settle();
      assert.equal((await read()).paint, true);
      assert.equal(await page.locator('.markdown-source[data-markdown-typewriter]').count(), 0);
    });
    await check(`${mode}-10-instant`, async () => {
      await selectMarkdownDisplay(page, '即时编辑'); await settle();
      assert.equal((await read()).paint, false);
    });
    await check(`${mode}-11-reading`, async () => {
      await selectMarkdownDisplay(page, '阅读预览'); await settle();
      assert.equal((await read()).paint, false);
      assert.equal((await read()).previewPaint, false);
      assert.equal((await read()).source, fixture);
    });
  }
  await check('compatible-12-fold-projection', async () => {
    await selectMarkdownDisplay(page, '源码');
    const input = page.locator('.markdown-native-input');
    await input.press('Control+Home');
    await page.keyboard.insertText('# Foldable heading\n\n');
    await page.locator('.cm-native-live .markdown-native-input').waitFor();
    await input.press('Control+Home'); await settle();
    const after = await read();
    assert.equal(after.paint && after.projectedPaint, true);
    assert.equal(after.gutterPaint, false);
    assert.equal(after.source, '# Foldable heading\n\n' + fixture);
  });
  await check('compatible-13-toggle-off', async () => {
    await openPageEditorOptions(page);
    await settle();
    const before = await read();
    assert.equal(before.paint, true);
    await toggle.uncheck(); await settle();
    const after = await read();
    assert.equal(after.paint || after.projectedPaint, false);
    for (const key of ['anchor', 'head', 'top', 'source', 'localVersion']) assert.equal(after[key], before[key], key);
  });
}
