import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createServer } from 'vite';
import { withCherryTestBrowser } from './cherry-test-browser.mjs';
import { cherryWorkbenchEntry } from './cherry-workbench-fixture.mjs';
import { cherryWorkbenchHtml } from './cherry-workbench-source.mjs';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';

const fixture = ['# Sample', '', 'A long line. '.repeat(32).trim(), '', '![Direct](https://example.invalid/a.png) and ![ref][id]', '', '[id]: https://example.invalid/b.png', '', '```md', '![literal](no.png)', '```', ''].join('\r\n');
const out = path.resolve(`docs/audit/markdown-structure-stats-${Date.now()}`);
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
  await withCherryTestBrowser({ out, address }, async ({ page, screenshot }) => {
    page.setDefaultTimeout(8000);
    await page.setViewportSize({ width: 1200, height: 800 });
    await page.goto(address);
    await page.waitForFunction(() => !!window.editorAcceptance?.view());
    await selectMarkdownDisplay(page, '源码');
    const footer = page.locator('.markdown-editor-footer');
    const detail = footer.locator('summary');
    const status = (lines, paragraphs, images, blocks) => `全文结构：${lines} 行 · ${paragraphs} 段 · ${images} 张图片 · ${blocks} 个代码块`;
    const original = status(12, 2, 2, 1);
    const snapshot = () => page.evaluate(() => {
      const { session } = window.editorAcceptance.store.getState();
      return { source: session.draft.content.source, version: session.localVersion, revision: session.expectedRevision };
    });
    const initial = await snapshot();
    assert.equal(initial.source, fixture);
    await footer.getByText(/^源码 .*字符/u).waitFor();
    assert.equal(await footer.getByText(original, { exact: true }).isVisible(), false);
    await detail.press('Enter');
    if (process.argv.includes('--negative-hide-structure')) await page.addStyleTag({ content: '.markdown-statistics-detail-body { display:none!important }' });
    assert.equal(await footer.getByText(original, { exact: true }).isVisible(), true, 'structure counts must be visible when details are open');
    await footer.getByText(original, { exact: true }).waitFor();
    assert.equal(await detail.evaluate(node => node === document.activeElement), true);
    assert.deepEqual(await snapshot(), initial);
    checks.push('keyboard detail disclosure exposes the whole-document structure without writing');
    await screenshot('01-source');
    await page.evaluate(() => window.editorAcceptance.multiSelect());
    await footer.getByText(/^选区 .*字符/u).waitFor();
    await footer.getByText(original, { exact: true }).waitFor();
    assert.deepEqual(await snapshot(), initial);
    checks.push('multi-selection character totals remain separate from full structure');
    await page.evaluate(() => {
      const view = window.editorAcceptance.view();
      view.dispatch({ changes: { from: view.state.doc.length, insert: '\nNew paragraph.\n\n    Indented code.' } });
    });
    await footer.getByText(status(15, 3, 2, 2), { exact: true }).waitFor();
    const undo = page.getByRole('button', { name: '撤销编辑' });
    await undo.click();
    await footer.getByText(original, { exact: true }).waitFor();
    assert.equal((await snapshot()).source, fixture);
    checks.push('edits and undo refresh structural counts on the active parse');
    await page.setViewportSize({ width: 410, height: 740 });
    await page.evaluate(async () => {
      document.documentElement.dataset.theme = 'dark';
      await window.editorAcceptance.settings.getState().change({ inputMode: 'compatible', sync: false });
    });
    await selectMarkdownDisplay(page, '阅读预览');
    await footer.getByText(original, { exact: true }).waitFor();
    assert.equal(await footer.locator('.markdown-cursor-position').count(), 0);
    assert.equal(await footer.locator('.markdown-display-modes button').count(), 4);
    assert.equal(await footer.evaluate(node => node.scrollWidth <= node.clientWidth + 1), true);
    await screenshot('02-narrow-reading');
    await detail.press('Space');
    await footer.getByText(original, { exact: true }).waitFor({ state: 'hidden' });
    checks.push('410px reading footer retains modes and supports keyboard collapse');
    await page.evaluate(() => window.editorAcceptance.openOther());
    const other = status(3, 1, 0, 0);
    await detail.waitFor();
    await detail.press('Enter');
    await footer.getByText(other, { exact: true }).waitFor();
    assert.equal(await footer.getByText(original, { exact: true }).count(), 0);
    checks.push('switching documents never displays the old structure as current');
    await screenshot('03-other-note');
  });
} finally {
  fs.writeFileSync(path.join(out, 'checks.json'), JSON.stringify(checks, null, 2));
  await server.close();
}
console.log(`${checks.length} structure statistics checks; evidence: ${out}`);
