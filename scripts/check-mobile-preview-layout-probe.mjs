import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { build, preview as servePreview } from 'vite';
import { withCherryTestBrowser } from './cherry-test-browser.mjs';
import { cherryWorkbenchHtml } from './cherry-workbench-source.mjs';
import { cherryWorkbenchEntry } from './cherry-workbench-fixture.mjs';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';
import { mobilePreviewFixture as fixture } from './cherry-mobile-preview-fixture.mjs';

// Feasibility only. CSS never enters the product and there is no mock toggle to ship.
const out = path.resolve(`docs/audit/mobile-preview-layout-probe-${Date.now()}`);
fs.mkdirSync(out, { recursive: true });
const index = path.join(out, 'index.html');
fs.writeFileSync(index, cherryWorkbenchHtml);
fs.writeFileSync(path.join(out, 'editor.tsx'), cherryWorkbenchEntry(fixture, { title: true }) + `
import {capturePreviewModeScroll, restorePreviewModeScroll} from '/src/editor/cherry/editorModeScroll';
import {analyzeMarkdown} from '/src/services/markdownPipeline';
const blocks = analyzeMarkdown(source).derived.blocks;
window.previewLayoutProbe = (active) => {
  const editor = window.editorAcceptance.view();
  const pane = document.querySelector('.markdown-preview-pane');
  const anchor = capturePreviewModeScroll(editor, pane, blocks);
  pane.closest('.markdown-panes').toggleAttribute('data-r07-layout-probe', active);
  restorePreviewModeScroll(editor, pane, blocks, anchor);
};`);
const browserDist = path.join(out, 'browser');
await build({ logLevel: 'warn', build: { outDir: browserDist, emptyOutDir: false, rolldownOptions: { input: index } } });
const server = await servePreview({ build: { outDir: browserDist }, preview: { host: '127.0.0.1', port: 19910, strictPort: true } });
const observations = [];
try {
  const address = 'http://127.0.0.1:19910/' + path.relative(process.cwd(), index).replaceAll('\\', '/');
  await withCherryTestBrowser({ out, address }, async ({ page, screenshot }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(address);
    const preview = page.locator('.markdown-preview-pane');
    const section = preview.getByRole('heading', { name: /第 5 节/u });
    const metrics = () => preview.evaluate(pane => ({ width: pane.offsetWidth, available: pane.parentElement.clientWidth,
      sourceWidth: document.querySelector('.markdown-source').offsetWidth, verticalScroll: pane.scrollTop,
      track: parseFloat(getComputedStyle(pane.parentElement).gridTemplateColumns.split(' ').at(-1)),
      tableScroll: pane.querySelector('.preview-table-scroll')?.scrollWidth ?? null,
      tableClient: pane.querySelector('.preview-table-scroll')?.clientWidth ?? null,
    }));
    const pinned = () => page.evaluate(() => {
      const { store, view } = window.editorAcceptance;
      const { session, draft } = store.getState();
      return { id: session.sessionId, version: session.localVersion, revision: session.baseRevision, source: draft.content.source,
        selection: view().state.selection.toJSON() };
    });
    const revealSection = () => section.evaluate(node => {
      const pane = node.closest('.markdown-preview-pane');
      pane.scrollTop += node.getBoundingClientRect().top - pane.getBoundingClientRect().top;
      window.originalPreviewNode = node;
    });
    const offset = () => section.evaluate(node => node.getBoundingClientRect().top - node.closest('.markdown-preview-pane').getBoundingClientRect().top);
    const set = state => page.evaluate(state => window.previewLayoutProbe(state), state);
    const mark = async (name, details) => {
      observations.push({ name, ...details });
      await screenshot(name);
    };
    await section.waitFor();
    const wide = await metrics(), initial = await pinned();
    assert.equal(await page.getByRole('button', { name: '移动端预览' }).count(), 0);
    await mark('01-current-split', wide);
    await page.addStyleTag({ content: `
      .markdown-panes[data-r07-layout-probe] .markdown-preview-pane { width: min(375px, 100%); justify-self: center; overflow-y: auto; background: var(--surface); box-shadow: 0 8px 24px #0002; }
      .markdown-panes[data-r07-layout-probe] .markdown-preview { padding: 25px min(30px, 8cqw); }` });
    await set(true);
    const narrow = await metrics();
    assert.equal(narrow.width, 375);
    assert.equal(narrow.sourceWidth, wide.sourceWidth);
    assert.ok(narrow.tableScroll > narrow.tableClient);
    assert.deepEqual(await pinned(), initial);
    await mark('02-sandbox-split-375', narrow);

    await selectMarkdownDisplay(page, '阅读预览');
    await section.waitFor();
    const readTable = await preview.locator('.preview-table').evaluate(table => {
      table.scrollLeft = table.scrollWidth;
      return { left: table.scrollLeft, vertical: table.closest('.markdown-preview-pane').scrollTop };
    });
    assert.ok(readTable.left > 0);
    await revealSection();
    await page.waitForFunction(() => document.querySelector('.markdown-preview-pane').scrollTop > 300);
    await set(false);
    await page.waitForFunction(() => Math.abs(document.querySelector('.markdown-preview-body h2:nth-of-type(5)').getBoundingClientRect().top - document.querySelector('.markdown-preview-pane').getBoundingClientRect().top) < 3);
    assert.ok(await section.evaluate(node => node === window.originalPreviewNode));
    await mark('03-sandbox-return-anchor', { offset: await offset(), sameHeading: true, readingTableScroll: readTable.left, ...await metrics() });
    await set(true);
    await page.waitForFunction(() => document.querySelector('.markdown-preview-pane').offsetWidth === 375);
    const pane = page.locator('.markdown-preview-pane');
    await pane.press('Control+f');
    await page.getByRole('textbox', { name: '查找阅读正文' }).fill('锚点检查');
    await page.getByRole('search', { name: '阅读查找' }).getByText('1 / 1').waitFor();
    await mark('04-sandbox-reading-find', await metrics());
    await page.keyboard.press('Escape');
    assert.ok(await pane.evaluate(node => node === document.activeElement));

    await page.setViewportSize({ width: 560, height: 720 });
    await selectMarkdownDisplay(page, '分栏');
    await pane.waitFor();
    const clamped = await metrics();
    assert.ok(clamped.width < 375 && Math.abs(clamped.width - clamped.track) <= 1, JSON.stringify(clamped));
    assert.ok(await pane.evaluate(node => node.getBoundingClientRect().right <= innerWidth + 1));
    assert.equal((await pinned()).source, initial.source);
    assert.equal((await pinned()).version, initial.version);
    await mark('05-sandbox-narrow-clamp', clamped);
  });
} finally {
  fs.writeFileSync(path.join(out, 'observations.json'), JSON.stringify(observations, null, 2));
  await new Promise((resolve, reject) => server.httpServer.close(error => error ? reject(error) : resolve()));
  console.log(`${observations.length} R07 layout probe observations; evidence: ${out}`);
}
