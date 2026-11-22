import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createServer } from 'vite';
import { withCherryTestBrowser } from './cherry-test-browser.mjs';
import { cherryWorkbenchEntry } from './cherry-workbench-fixture.mjs';
import { cherryWorkbenchHtml } from './cherry-workbench-source.mjs';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';

const noCapture = process.argv.includes('--no-pointer-capture');
const out = path.resolve(`docs/audit/cherry-paragraph-handle-${Date.now()}${noCapture ? '-no-capture' : ''}`);
fs.mkdirSync(out, { recursive: true });
const prefix = '# 夹具标题\r\n\r\n',
  alpha = 'Alpha 段落  \r\n第二行😀',
  beta = 'Beta 段落',
  gap = '\r\n\r\n';
const tail = `${gap}> Single quote${gap}> > Nested quote${gap}- Nested item${gap}\u0060\u0060\u0060txt\r\nFenced code\r\n\u0060\u0060\u0060\r\n`;
const source = prefix + alpha + gap + beta + tail;
const index = path.join(out, 'index.html');
fs.writeFileSync(index, cherryWorkbenchHtml);
fs.writeFileSync(path.join(out, 'editor.tsx'), cherryWorkbenchEntry(source, { writing: true, switchDocuments: true }));
const indexPath = path.relative(process.cwd(), index).split(path.sep).join('/');
const simpleRoot = path.join(out, 'simple');
fs.mkdirSync(simpleRoot);
const simpleSource = 'Alpha 普通段落\n\nBeta 普通段落';
const simpleIndex = path.join(simpleRoot, 'index.html');
fs.writeFileSync(simpleIndex, cherryWorkbenchHtml);
fs.writeFileSync(path.join(simpleRoot, 'editor.tsx'), cherryWorkbenchEntry(simpleSource, { writing: true }));
const simplePath = path.relative(process.cwd(), simpleIndex).split(path.sep).join('/');
const server = await createServer({
  optimizeDeps: { entries: [index, simpleIndex] },
  server: { host: '127.0.0.1', port: 0, hmr: false, watch: { ignored: ['**/src-tauri/**', '**/docs/audit/**'] } },
});
const checks = [];
try {
  await server.listen();
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  await withCherryTestBrowser({ out, address: `${origin}/${indexPath}` }, async ({ page, address, screenshot }) => {
    page.setDefaultTimeout(6000);
    if (noCapture) await page.addInitScript(() => {
      // WebView2 can leave move/up on the hit-tested element instead of the pressed handle.
      const capture = Element.prototype.setPointerCapture;
      Element.prototype.setPointerCapture = function (id) {
        if (!this.matches('.markdown-paragraph-handle')) capture.call(this, id);
      };
    });
    const pane = page.locator('.markdown-source');
    const handle = pane.getByRole('button', { name: '段落操作', exact: true });
    const menu = pane.getByRole('menu', { name: '段落操作' });
    const action = (name) => menu.getByRole('menuitem', { name, exact: true });
    const body = pane.getByRole('textbox', { name: '笔记正文', exact: true });
    const waitSource = (expected) =>
      page.waitForFunction(
        (expected) => window.editorAcceptance.store.getState().draft.content.source === expected,
        expected,
      );
    const readSource = () => page.evaluate(() => window.editorAcceptance.store.getState().draft.content.source);
    const select = (text) =>
      page.evaluate((text) => {
        const editor = window.editorAcceptance.view(),
          at = editor.state.doc.toString().indexOf(text);
        if (at < 0) throw new Error(`Missing fixture text ${text}`);
        editor.dispatch({ selection: { anchor: at + 1 }, scrollIntoView: true });
      }, text);
    const ready = (text) =>
      page.locator('.markdown-preview-body').getByText(text, { exact: false }).first().waitFor({ state: 'attached' });
    async function keyboardOpen(text) {
      await pane.locator('..').locator('.markdown-preview[aria-busy=false]').waitFor({ state: 'attached' });
      await select(text);
      await body.focus();
      await page.keyboard.press('Control+Shift+F10');
      await menu.waitFor();
    }
    async function undo(expected) {
      assert.equal(await body.evaluate((el) => el === document.activeElement), true);
      await page.keyboard.press('Control+z');
      await waitSource(expected);
    }
    async function hover(text) {
      await pane.locator('..').locator('.markdown-preview[aria-busy=false]').waitFor({ state: 'attached' });
      const point = await page.evaluate((text) => {
        const editor = window.editorAcceptance.view();
        const at = editor.state.doc.toString().indexOf(text) + 1;
        const rect = editor.coordsAtPos(at);
        return rect && { x: rect.left + 1, y: (rect.top + rect.bottom) / 2 };
      }, text);
      assert.ok(point, `visible point for ${text}`);
      await page.mouse.move(point.x, point.y);
      return point;
    }
    for (const [display, input] of [
      ['源码', 'standard'],
      ['分栏', 'standard'],
      ['源码', 'compatible'],
      ['分栏', 'compatible'],
    ]) {
      const scope = `${display === '源码' ? 'source' : 'split'}-${input}`;
      await page.setViewportSize({ width: input === 'compatible' ? 780 : 1200, height: 770 });
      await page.emulateMedia({
        reducedMotion: input === 'compatible' ? 'reduce' : 'no-preference',
        forcedColors: display === '源码' && input === 'compatible' ? 'active' : 'none',
      });
      await page.goto(address);
      await body.waitFor();
      await page.evaluate(
        async ({ input, dark }) => {
          document.documentElement.dataset.theme = dark ? 'dark' : 'light';
          await window.editorAcceptance.settings.getState().change({ inputMode: input });
        },
        { input, dark: display === '分栏' },
      );
      await selectMarkdownDisplay(page, display);
      await body.waitFor();
      assert.equal(await body.evaluate((el) => el instanceof HTMLTextAreaElement), input === 'compatible');
      await ready('Beta 段落');
      await waitSource(source);
      await keyboardOpen('Beta 段落');
      await page.keyboard.press('ArrowDown');
      assert.equal(await action('上移段落').evaluate((el) => el === document.activeElement), true);
      assert.equal(await action('下移段落').isDisabled(), true, 'cannot cross the quote');
      assert.deepEqual(await menu.getByRole('menuitem').allTextContents(), [
        '转为段落',
        '转为引用',
        '上移段落',
        '下移段落',
        '复制段落',
        '删除段落',
      ]);
      const box = await menu.boundingBox(),
        bounds = await pane.boundingBox();
      assert.ok(box && bounds && box.x >= bounds.x && box.x + box.width <= bounds.x + bounds.width + 1);
      await screenshot(`${scope}-01-menu`);
      await page.keyboard.press('Enter');
      await waitSource(prefix + beta + gap + alpha + tail);
      await screenshot(`${scope}-02-moved-up`);
      await undo(source);
      await ready('Beta 段落');
      await keyboardOpen('Alpha 段落');
      assert.equal(await action('上移段落').isDisabled(), true, 'cannot cross the heading');
      await page.keyboard.press('ArrowDown');
      assert.equal(await action('下移段落').evaluate((el) => el === document.activeElement), true);
      await page.keyboard.press('Enter');
      await waitSource(prefix + beta + gap + alpha + tail);
      await undo(source);
      checks.push(`${scope}: exact move up/down, disabled boundary, focus and one undo`);
      await ready('Beta 段落');
      await keyboardOpen('Alpha 段落');
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('ArrowDown');
      assert.equal(await action('复制段落').evaluate((el) => el === document.activeElement), true);
      await page.keyboard.press('Enter');
      await waitSource(prefix + alpha + gap + alpha + gap + beta + tail);
      await screenshot(`${scope}-03-duplicated`);
      await undo(source);
      await ready('Beta 段落');
      await keyboardOpen('Alpha 段落');
      await page.keyboard.press('End');
      assert.equal(await action('删除段落').evaluate((el) => el === document.activeElement), true);
      await page.keyboard.press('Enter');
      await waitSource(prefix + '\r\n' + beta + tail);
      await screenshot(`${scope}-04-deleted`);
      await undo(source);
      checks.push(`${scope}: copy/delete exact paragraph, arrow/end, focus and one undo`);
      await ready('Beta 段落');
      await keyboardOpen('Alpha 段落');
      await page.keyboard.press('Escape');
      await menu.waitFor({ state: 'detached' });
      assert.equal(await body.evaluate((el) => el === document.activeElement), true);
      assert.equal(await readSource(), source);
      checks.push(`${scope}: escape restores input focus without writing`);
      await keyboardOpen('Alpha 段落');
      assert.equal(await action('转为段落').isDisabled(), true);
      assert.equal(await action('转为引用').evaluate(el => el === document.activeElement), true);
      await page.keyboard.press('Enter');
      const quoted = ['> Alpha 段落  ', '> 第二行😀'].join('\r\n');
      await waitSource(prefix + quoted + gap + beta + tail);
      await screenshot(`${scope}-05-quoted`);
      await undo(source);
      await keyboardOpen('Single quote');
      assert.equal(await action('转为引用').isDisabled(), true);
      await screenshot(`${scope}-06-quote-menu`);
      await page.keyboard.press('Enter');
      await waitSource(source.replace('> Single quote', 'Single quote'));
      await undo(source);
      checks.push(`${scope}: quote conversion preserves every line, scope, focus, and one undo`);

      const betaPoint = await hover('Beta 段落');
      await hover('Alpha 段落');
      await handle.waitFor();
      await handle.hover();
      await page.mouse.down();
      await page.mouse.move(betaPoint.x, betaPoint.y, { steps: 10 });
      await pane.locator('.markdown-paragraph-drop-line').waitFor();
      assert.equal(await readSource(), source);
      await screenshot(`${scope}-07-drag-target`);
      await page.mouse.up();
      await waitSource(prefix + beta + gap + alpha + tail);
      await undo(source);
      await hover('Alpha 段落');
      await handle.waitFor();
      await handle.hover();
      await page.mouse.down();
      await hover('Single quote');
      await pane.locator('.markdown-paragraph-drop-line').waitFor({ state: 'detached' });
      await page.mouse.up();
      assert.equal(await readSource(), source);
      checks.push(`${scope}: mouse drag previews before writing, commits one undoable change, rejects quote boundary`);

    }
    await page.goto(address);
    await ready('Beta 段落');
    await body.waitFor();
    await hover('Alpha 段落');
    await handle.waitFor();
    await handle.click();
    await menu.waitFor();
    await hover('Beta 段落');
    assert.equal(await action('上移段落').isDisabled(), true, 'menu remains pinned to Alpha');
    await screenshot('pointer-01-locked');
    await action('复制段落').click();
    await waitSource(prefix + alpha + gap + alpha + gap + beta + tail);
    await undo(source);
    checks.push('pointer: six-dot trigger and frozen target while hovering neighboring paragraph');
    const destination = await hover('Beta 段落');
    const dropLine = pane.locator('.markdown-paragraph-drop-line');
    async function beginDrag() {
      await hover('Alpha 段落');
      await handle.waitFor();
      await handle.hover();
      await page.mouse.down();
      await page.mouse.move(destination.x, destination.y, { steps: 6 });
      await dropLine.waitFor();
    }
    await beginDrag();
    await page.keyboard.press('Escape');
    await page.mouse.up();
    await dropLine.waitFor({ state: 'detached' });
    assert.equal(await readSource(), source);
    await beginDrag();
    await page.evaluate(() => window.editorAcceptance.view().dispatch({ changes: { from: 0, insert: 'X' } }));
    await dropLine.waitFor({ state: 'detached' });
    await page.mouse.up();
    assert.equal(await readSource(), 'X' + source);
    await undo(source);
    checks.push('drag Escape and intervening source edit discard the drop without retargeting or writing');

    await ready('Beta 段落');
    await keyboardOpen('Alpha 段落');
    const stale = await action('删除段落').elementHandle();
    await page.evaluate(() => window.editorAcceptance.view().dispatch({ changes: { from: 0, insert: 'X' } }));
    await menu.waitFor({ state: 'detached' });
    await stale.evaluate((button) => button.click());
    assert.equal(await readSource(), 'X' + source);
    checks.push('stale menu cannot delete after a newer edit');
    await ready('Beta 段落');
    await keyboardOpen('Alpha 段落');
    await page.evaluate(() => window.editorAcceptance.openOther());
    await menu.waitFor({ state: 'detached' });
    await waitSource(await page.evaluate(() => window.editorAcceptance.otherSource));
    checks.push('document switch closes the menu without writing the other note');

    await page.goto(address);
    await ready('Beta 段落');
    await select('Nested quote');
    await body.focus();
    await page.keyboard.press('Control+Shift+F10');
    assert.equal(await menu.count(), 0);
    await select('Alpha 段落');
    await body.focus();
    await body.evaluate((el) => el.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true })));
    await page.keyboard.press('Control+Shift+F10');
    assert.equal(await menu.count(), 0);
    await body.evaluate((el) => el.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true })));
    assert.equal(await readSource(), source);
    checks.push('nested quote and composition block operations');
    await page.evaluate(() => window.editorAcceptance.renderEditor(true));
    await page.waitForFunction(() => window.editorAcceptance.view().state.readOnly);
    await hover('Alpha 段落');
    assert.equal(await handle.count(), 0);
    await page.evaluate(() => window.editorAcceptance.renderEditor(false));
    await page.waitForFunction(() => !window.editorAcceptance.view().state.readOnly);
    for (const mode of ['即时编辑', '阅读预览']) {
      await selectMarkdownDisplay(page, mode);
      await pane.locator('.markdown-paragraph-layer').waitFor({ state: 'detached' });
    }
    checks.push('read-only, live and reading modes have no handle');

    await page.goto(`${origin}/${simplePath}`);
    await body.waitFor();
    await ready('Beta 普通段落');
    await page.evaluate(() => window.editorAcceptance.settings.getState().change({ inputMode: 'compatible' }));
    await pane.locator('textarea.markdown-native-input').waitFor();
    await body.evaluate((el) => {
      const rect = el.getBoundingClientRect();
      el.dataset.point = JSON.stringify({ x: rect.left + 100, y: rect.top + 25 });
    });
    const point = JSON.parse(await body.getAttribute('data-point'));
    await page.mouse.move(point.x, point.y);
    await handle.waitFor();
    await handle.click();
    await action('复制段落').click();
    await waitSource('Alpha 普通段落\n\nAlpha 普通段落\n\nBeta 普通段落');
    await screenshot('compatible-full-textarea-pointer');
    await undo(simpleSource);
    checks.push('compatible full textarea: pointer selects the first paragraph and undo restores LF source');
    // A real validation Worker must be able to commit the exact, local change on a larger source.
    const suffix =
      '\n\n' +
      Array.from({ length: 1100 }, (_, row) => `Synthetic untouched paragraph ${row} ${(row + '字').repeat(15)}`).join(
        '\n\n',
      );
    await page.evaluate((suffix) => {
      const editor = window.editorAcceptance.view();
      editor.dispatch({ changes: { from: editor.state.doc.length, insert: suffix } });
    }, suffix);
    const large = simpleSource + suffix;
    await waitSource(large);
    await keyboardOpen('Alpha 普通段落');
    await action('复制段落').click();
    await waitSource('Alpha 普通段落\n\n' + large);
    await undo(large);
    checks.push('large-document Worker validates the splice and preserves the complete untouched suffix');
  });
} finally {
  fs.writeFileSync(path.join(out, 'checks.json'), JSON.stringify(checks, null, 2));
  await server.close();
  console.log(`${checks.length} paragraph-handle scenarios; evidence: ${out}`);
}
