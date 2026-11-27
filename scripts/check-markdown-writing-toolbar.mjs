import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createServer } from 'vite';
import { withCherryTestBrowser } from './cherry-test-browser.mjs';
import { cherryWorkbenchEntry } from './cherry-workbench-fixture.mjs';
import { cherryWorkbenchHtml } from './cherry-workbench-source.mjs';
import { openPageEditorOptions } from './page-appearance-controls.mjs';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';

const negative = process.argv.includes('--negative-control');
const fixture = Array.from({ length: 100 }, (_, i) => `alpha ${i}`).join('\n\n');
const out = path.resolve(`docs/audit/markdown-writing-toolbar-${negative ? 'negative-' : ''}${Date.now()}`);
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
console.log(`${checks.length} writing toolbar scenarios; evidence: ${out}`);

async function exercise({ page, address, screenshot }) {
  page.setDefaultTimeout(7000);
  const tools = page.getByRole('group', { name: 'Markdown 写作工具', exact: true });
  const body = page.getByRole('textbox', { name: '笔记正文', exact: true });
  const settings = page.getByRole('button', { name: '页面与阅读', exact: true });
  const find = page.getByRole('button', { name: '查找替换', exact: true });
  const undo = page.getByRole('button', { name: '撤销编辑', exact: true });
  const redo = page.getByRole('button', { name: '重做编辑', exact: true });
  const visibility = page.getByRole('checkbox', { name: '显示写作工具栏', exact: true });
  const snapshot = () => page.evaluate(() => {
    const { view, store, settings } = window.editorAcceptance;
    const editor = view();
    const native = editor.dom.querySelector('.markdown-native-input');
    const preview = document.querySelector('.markdown-preview-pane');
    const { localVersion, baseRevision, draft } = store.getState().session;
    return { source: draft.content.source, localVersion, baseRevision, settings: settings.getState().value,
      selection: editor.state.selection.toJSON(), nativeSelection: native && [native.selectionStart, native.selectionEnd],
      scroll: [editor.scrollDOM, native, preview].map(node => node && [node.scrollTop, node.scrollLeft]) };
  });
  const settle = () => page.evaluate(async () => {
    for (let i = 0; i < 5; i++) await new Promise(requestAnimationFrame);
  });
  const record = async name => { await screenshot(name); checks.push(name); };
  const palette = async label => {
    await page.keyboard.press('Control+Shift+P');
    const query = page.getByRole('combobox', { name: '搜索命令' });
    await query.fill(label);
    const option = page.getByRole('option').filter({ hasText: label });
    assert.equal(await option.getAttribute('aria-disabled'), 'false');
    await query.press('Enter');
    await query.waitFor({ state: 'hidden' });
  };
  for (const compatible of [false, true]) {
    const name = compatible ? 'compatible-narrow-dark' : 'standard-wide-light';
    await page.setViewportSize(compatible ? { width: 570, height: 620 } : { width: 1200, height: 760 });
    await page.emulateMedia({ colorScheme: compatible ? 'dark' : 'light', reducedMotion: 'reduce' });
    await page.goto(address);
    await tools.waitFor();
    await page.evaluate(theme => { document.documentElement.dataset.theme = theme; }, compatible ? 'dark' : 'light');
    if (compatible) {
      const options = await openPageEditorOptions(page);
      await options.getByRole('combobox', { name: '正文输入方式' }).selectOption('compatible');
      await page.locator('.markdown-native-input').waitFor();
      await page.keyboard.press('Escape');
    }
    await selectMarkdownDisplay(page, '分栏');
    await body.focus();
    await page.keyboard.press('Control+End');
    await page.keyboard.insertText(' memo');
    for (let i = 0; i < 30; i++) await page.keyboard.press('ArrowUp');
    await page.keyboard.press('Home');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Control+Shift+ArrowLeft');
    await page.locator('.markdown-preview-pane').evaluate(node => { node.scrollTop = 420; });
    await settle();
    const before = await snapshot();
    assert.ok(before.source.endsWith(' memo'));
    assert.ok(before.scroll.slice(0, 2).some(position => position?.[0] > 0));
    assert.ok(before.scroll[2][0] > 0);
    await page.evaluate(() => { window.toolbarTestEditor = window.editorAcceptance.view(); });
    await record(`${name}-before`);

    await openPageEditorOptions(page);
    if (negative) await visibility.evaluate(node => node.addEventListener('click', event => event.preventDefault(), { once: true }));
    await visibility.press('Space');
    await tools.waitFor({ state: 'hidden', timeout: 2500 });
    assert.equal(await visibility.isChecked(), false);
    assert.ok(await visibility.evaluate(node => node === document.activeElement));
    await page.keyboard.press('Escape');
    assert.ok(await settings.evaluate(node => node === document.activeElement));
    await settle();
    assert.deepEqual(await snapshot(), before);
    assert.ok(await page.evaluate(() => window.toolbarTestEditor === window.editorAcceptance.view()));
    assert.equal(await page.getByRole('button', { name: 'Aa 文字与底色' }).count(), 0);
    await record(`${name}-hidden`);

    await find.click();
    await page.locator('.markdown-find').waitFor();
    await page.keyboard.press('Escape');
    await page.locator('.markdown-find').waitFor({ state: 'hidden' });
    await body.focus();
    await page.keyboard.press('Control+Home');
    await page.keyboard.press('Shift+End');
    await page.keyboard.press('Alt+F10');
    await page.locator('.markdown-selection-toolbar').getByRole('button', { name: '加粗', exact: true }).waitFor();
    await record(`${name}-selection-bar`);
    await page.keyboard.press('Escape');
    await undo.click();
    assert.equal((await snapshot()).source, fixture);
    await redo.click();
    assert.equal((await snapshot()).source, before.source);
    await selectMarkdownDisplay(page, '源码');
    assert.equal(await tools.count(), 0);
    await selectMarkdownDisplay(page, '分栏');
    assert.equal(await tools.count(), 0);
    await body.focus();
    const selection = (await snapshot()).selection;
    await palette('显示写作工具栏');
    await tools.waitFor();
    assert.deepEqual((await snapshot()).selection, selection);
    assert.ok(await body.evaluate(node => node === document.activeElement));
    await record(`${name}-restored`);

    // Start an input composition after opening settings, then dispatch its normal click path.
    await openPageEditorOptions(page);
    await body.dispatchEvent('compositionstart');
    await visibility.dispatchEvent('click');
    assert.equal(await visibility.isChecked(), true);
    await tools.waitFor();
    await body.dispatchEvent('compositionend');
    await page.keyboard.press('Escape');
    await record(`${name}-composition-protected`);
  }
  await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' });
  await selectMarkdownDisplay(page, '分栏');
  await tools.locator('button').first().focus();
  await palette('隐藏写作工具栏');
  await tools.waitFor({ state: 'hidden' });
  assert.ok(await body.evaluate(node => node === document.activeElement));
  await openPageEditorOptions(page);
  await record('forced-colors-restore-setting');
  await visibility.press('Space');
  await tools.waitFor();
  await record('palette-hide-settings-show');
  await page.keyboard.press('Escape');
  await palette('隐藏写作工具栏');
  await tools.waitFor({ state: 'hidden' });
  await page.reload();
  await tools.waitFor();
  await record('new-session-default-visible');
}
