import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createServer } from 'vite';
import { foldFixture as fixture } from './cherry-source-fold-fixture.mjs';
import { withCherryTestBrowser } from './cherry-test-browser.mjs';
import { cherryWorkbenchEntry } from './cherry-workbench-fixture.mjs';
import { cherryWorkbenchHtml } from './cherry-workbench-source.mjs';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';

// Exercise the default workbench with an isolated in-memory repository.
const out = path.resolve(`docs/audit/cherry-source-fold-host-${Date.now()}`);
fs.mkdirSync(out, { recursive: true });
const index = path.join(out, 'index.html');
fs.writeFileSync(index, cherryWorkbenchHtml);
fs.writeFileSync(
  path.join(out, 'editor.tsx'),
  cherryWorkbenchEntry(fixture, { writing: true }),
);
const server = await createServer({
  optimizeDeps: { entries: [index] },
  server: {
    host: '127.0.0.1',
    port: 0,
    hmr: false,
    watch: { ignored: ['**/src-tauri/**', '**/docs/audit/**'] },
  },
});
const observations = [];
try {
  await server.listen();
  const address = `http://127.0.0.1:${server.httpServer.address().port}/${path.relative(process.cwd(), index).split(path.sep).join('/')}?layout=writing`;
  await withCherryTestBrowser({ out, address }, exercise);
} finally {
  fs.writeFileSync(path.join(out, 'observations.json'), JSON.stringify(observations, null, 2));
  await server.close();
}
console.log(JSON.stringify({ out, observations: observations.length }));

async function exercise({ page, address, screenshot }) {
  page.setDefaultTimeout(8000);
  await page.setViewportSize({ width: 1200, height: 900 });
  const editor = page.locator('.markdown-source');
  const gutter = editor.locator('.cm-foldGutter');
  const placeholder = editor.locator('.cm-foldPlaceholder');
  const needle = 'HIDDEN SECTION needle';
  const snapshot = () =>
    page.evaluate(() => {
      const { view, store } = window.editorAcceptance,
        { session } = store.getState();
      return {
        source: session.draft.content.source,
        revision: session.expectedRevision,
        version: session.localVersion,
        selection: view().state.selection.toJSON(),
      };
    });
  for (const [mode, label] of [
    ['source', '源码'],
    ['split', '分栏'],
  ]) {
    await page.goto(address);
    await page.waitForFunction(() => !!window.editorAcceptance?.view());
    await page.evaluate(
      (theme) => {
        document.documentElement.dataset.theme = theme;
      },
      mode === 'source' ? 'light' : 'dark',
    );
    await selectMarkdownDisplay(page, label);
    await gutter.waitFor();
    assert.equal(await gutter.count(), 1);
    const expanded = gutter.locator('.cm-gutterElement:not([style*="visibility"]) > [title]');
    const before = await snapshot();
    assert.equal(before.source, fixture);
    await screenshot(`${mode}-01-standard-expanded`);
    const foldSection = () => expanded.nth(1).click();
    await foldSection();
    await placeholder.waitFor();
    assert.equal(await editor.getByText(needle, { exact: true }).count(), 0);
    assert.deepEqual(await snapshot(), before);
    await screenshot(`${mode}-02-standard-folded`);
    await page.getByRole('button', { name: '查找替换', exact: true }).click();
    const find = page.getByRole('textbox', { name: '查找文本' });
    await find.fill(needle);
    await find.press('Enter');
    await editor.getByText(needle, { exact: true }).waitFor();
    const found = await snapshot();
    const { anchor, head } = found.selection.ranges[0];
    assert.equal(fixture.slice(Math.min(anchor, head), Math.max(anchor, head)), needle);
    assert.deepEqual({ ...found, selection: before.selection }, before);
    await screenshot(`${mode}-03-search-revealed`);
    await find.press('Escape');
    const input = editor.locator('.cm-content');
    await input.press('Control+Home');
    await foldSection();
    await placeholder.waitFor();
    await page.getByRole('button', { name: '展开文档目录', exact: true }).click();
    await page
      .getByRole('navigation', { name: '当前文档目录' })
      .getByRole('button', { name: 'Nested jump target', exact: true })
      .click();
    await placeholder.waitFor({ state: 'detached' });
    const jumped = await snapshot();
    assert.equal(jumped.selection.ranges[0].head, fixture.indexOf('### Nested jump target'));
    assert.deepEqual({ ...jumped, selection: before.selection }, before);
    await screenshot(`${mode}-04-outline-revealed`);
    await page.getByRole('button', { name: '收起文档目录', exact: true }).click();
    observations.push({
      mode,
      input: 'standard',
      result: 'direct fold, source search and outline reveal; original draft/revision preserved',
    });

    await input.press('Control+Home');
    await foldSection();
    await placeholder.waitFor();
    await page.evaluate(() => window.editorAcceptance.settings.getState().change({ inputMode: 'compatible' }));
    const textarea = editor.locator('.markdown-native-input');
    await textarea.waitFor();
    assert.equal(await gutter.isVisible(), true);
    assert.equal(await placeholder.count(), 1);
    assert.equal(await editor.getByText(needle, { exact: true }).count(), 0);
    assert.deepEqual(await snapshot(), before);
    await textarea.press('Control+a');
    await placeholder.waitFor({ state: 'detached' });
    const all = await snapshot();
    assert.deepEqual(all.selection.ranges, [{ anchor: 0, head: fixture.length }]);
    assert.equal(await textarea.inputValue(), fixture);
    assert.deepEqual({ ...all, selection: before.selection }, before);
    await screenshot(`${mode}-05-compatible-revealed-selection`);
    observations.push({ mode, input: 'compatible', result: 'visible fold and complete Ctrl+A reveal without document writes' });
  }
  for (const label of ['即时编辑', '阅读预览']) {
    await selectMarkdownDisplay(page, label);
    assert.equal(await gutter.count(), 0, `${label} must not expose W06`);
  }
}
