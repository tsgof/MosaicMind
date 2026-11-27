import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createServer } from 'vite';
import { withCherryTestBrowser } from './cherry-test-browser.mjs';
import { runCherryUpstream } from './cherry-upstream-browser.mjs';
import { cherryWorkbenchEntry } from './cherry-workbench-fixture.mjs';
import { cherryWorkbenchHtml } from './cherry-workbench-source.mjs';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';

const findNextFixture = '# Atlas\n\nalpha one\n\nalpha two\n\nalpha three';
const f3 = process.argv.includes('--f3');
const next = f3 ? 'F3' : 'Control+g';
const previous = f3 ? 'Shift+F3' : 'Control+Shift+KeyG';

const upstream = await runCherryUpstream({
  feature: f3 ? 'find-f3' : 'find-next', fixture: findNextFixture, withBrowser: withCherryTestBrowser,
  async exercise({ page, address, observations, screenshot }) {
    for (const [mode, theme, width] of [['edit&preview', 'light', 1200], ['editOnly', 'dark', 640]]) {
      await page.setViewportSize({ width, height: 760 });
      await page.goto(`${address}?mode=${encodeURIComponent(mode)}&theme=${theme}`);
      const body = page.locator('.cm-content').first();
      const defaultQuery = page.locator('.cm-search input[name="search"]');
      const cherryQuery = page.locator('.cherry-searcher__input');
      const read = () => page.evaluate(() => {
        const { doc, selection } = window.cherry.editor.editor.view.state;
        return { source: doc.toString(), range: [selection.main.from, selection.main.to] };
      });
      const record = async (name, range) => {
        const observed = await read();
        assert.deepEqual(observed, { source: findNextFixture, range });
        observations.push({ mode, name, ...observed });
        await screenshot(`${theme}-${name}`);
      };
      await body.press('Control+Home');
      await body.press(next);
      await defaultQuery.waitFor();
      assert.equal(await defaultQuery.inputValue(), '');
      assert.ok(await defaultQuery.evaluate(node => node === document.activeElement));
      await record('empty-opens-default-panel', [0, 0]);
      await defaultQuery.press('Escape');
      await body.press('Control+Home');
      await body.press('ArrowDown');
      await body.press('ArrowDown');
      for (let i = 0; i < 5; i++) await body.press('Shift+ArrowRight');
      await body.press(next);
      await defaultQuery.waitFor();
      assert.equal(await defaultQuery.inputValue(), 'alpha');
      await record('selection-seeds-default-panel', [9, 14]);
      await defaultQuery.press('Escape');
      await body.press('Control+f');
      await cherryQuery.fill('alpha');
      await page.waitForFunction(() => document.querySelector('.cherry-searcher__counter')?.textContent.endsWith('/3'));
      await cherryQuery.press(next);
      assert.ok(await cherryQuery.evaluate(node => node === document.activeElement));
      assert.equal(await defaultQuery.count(), 0);
      await record('cherry-field-does-not-navigate', [9, 14]);
      await cherryQuery.press('Escape');
      await body.press(next);
      assert.equal(await defaultQuery.count(), 0);
      await record('existing-query-finds-next', [20, 25]);
      await body.press(previous);
      await record('existing-query-finds-previous', [9, 14]);
    }
  },
});
console.log(`${upstream.observations.length} Cherry observations; evidence: ${upstream.out}`);
if (f3 || !process.argv.includes('--pre-implementation')) process.exit(0);

const out = path.resolve(`docs/audit/markdown-find-next-baseline-${Date.now()}`);
fs.mkdirSync(out, { recursive: true });
const index = path.join(out, 'index.html');
fs.writeFileSync(index, cherryWorkbenchHtml);
fs.writeFileSync(path.join(out, 'editor.tsx'), cherryWorkbenchEntry(findNextFixture));
const server = await createServer({ optimizeDeps: { entries: [index] }, server: {
  host: '127.0.0.1', port: 0, hmr: false, watch: { ignored: ['**/src-tauri/**', '**/docs/audit/**'] },
} });
const observations = [];
try {
  await server.listen();
  const address = `http://127.0.0.1:${server.httpServer.address().port}/${path.relative(process.cwd(), index).split(path.sep).join('/')}`;
  await withCherryTestBrowser({ out, address }, async ({ page, screenshot }) => {
    page.setDefaultTimeout(10000);
    for (const [input, mode, theme, width] of [
      ['standard', '分栏', 'light', 1200], ['standard', '源码', 'dark', 640],
      ['compatible', '分栏', 'light', 1200], ['compatible', '源码', 'dark', 640],
    ]) {
      await page.setViewportSize({ width, height: 760 });
      await page.goto(address);
      await page.waitForFunction(() => !!window.editorAcceptance?.view());
      await page.evaluate(async ({ input, theme }) => {
        document.documentElement.dataset.theme = theme;
        await window.editorAcceptance.settings.getState().change({ inputMode: input });
      }, { input, theme });
      await selectMarkdownDisplay(page, mode);
      const prose = page.locator(input === 'standard' ? '.markdown-source .cm-content' : '.markdown-native-input');
      const query = page.locator('.cherry-searcher__input');
      const read = () => page.evaluate(() => {
        const { store, view } = window.editorAcceptance;
        const { from, to } = view().state.selection.main;
        const session = store.getState().session;
        return { source: session.draft.content.source, version: session.localVersion, range: [from, to] };
      });
      await prose.press('Control+Home');
      const before = await read();
      assert.equal(before.source, findNextFixture);
      await prose.press('Control+g');
      assert.deepEqual(await read(), before);
      assert.equal(await page.locator('.cm-search,.cherry-searcher,.cm-goto-line').count(), 0);
      await screenshot(`${input}-${theme}-no-query`);
      await prose.press('Control+f');
      await query.fill('alpha');
      await page.waitForFunction(() => document.querySelector('.cherry-searcher__counter')?.textContent.endsWith('/3'));
      await screenshot(`${input}-${theme}-existing-find`);
      await query.press('Escape');
      await query.waitFor({ state: 'hidden' });
      const matched = await read();
      assert.deepEqual(matched, { ...before, range: [9, 14] });
      await prose.press('Control+g');
      await prose.press('Control+Shift+KeyG');
      assert.deepEqual(await read(), matched);
      assert.equal(await page.locator('.cm-search,.cherry-searcher,.cm-goto-line').count(), 0);
      observations.push({ input, mode, before, matched });
      await screenshot(`${input}-${theme}-no-navigation`);
    }
  });
} finally {
  fs.writeFileSync(path.join(out, 'observations.json'), JSON.stringify(observations, null, 2));
  await server.close();
}
console.log(`${observations.length} MosaicMind scenarios; evidence: ${out}`);
