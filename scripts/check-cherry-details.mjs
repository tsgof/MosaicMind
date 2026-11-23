import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createServer } from 'vite';
import { cherryWorkbenchEntry } from './cherry-workbench-fixture.mjs';
import { cherryWorkbenchHtml } from './cherry-workbench-source.mjs';
import { detailFixture } from './cherry-details-fixture.mjs';
import { withCherryTestBrowser } from './cherry-test-browser.mjs';
import { runCherryUpstream } from './cherry-upstream-browser.mjs';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';

async function exercise({ page, screenshot }, article, scope) {
  const blocks = article.locator('.cherry-detail details');
  await blocks.first().waitFor();
  assert.equal(await blocks.count(), 5);
  assert.deepEqual(await blocks.evaluateAll(nodes => nodes.map(node => node.open)), [false, false, false, true, true]);
  const summary = blocks.first().locator('summary');
  assert.equal(await summary.locator('strong').textContent(), 'Extra notes');
  const body = blocks.first().getByText('Hidden example needle.');
  assert.equal(await body.isVisible(), false);
  await screenshot(`${scope}-01-initial`);
  await summary.click();
  await body.waitFor();
  await screenshot(`${scope}-02-click-open`);
  await summary.press('Space');
  await body.waitFor({ state: 'hidden' });
  await summary.press('Enter');
  await body.waitFor();
  assert.equal(await summary.evaluate(node => node === document.activeElement), true);
  await screenshot(`${scope}-03-keyboard-open`);
  await summary.press('Space');
  await body.waitFor({ state: 'hidden' });
  assert.deepEqual(await blocks.evaluateAll(nodes => nodes.map(node => node.open)), [false, false, false, true, true]);
  return blocks;
}

if (process.argv[2]) {
  const upstream = await runCherryUpstream({ feature: 'details', fixture: detailFixture,
    async exercise(context) {
      const { page, address, observations } = context;
      for (const theme of ['light', 'dark']) {
        await page.setViewportSize({ width: 1200, height: 900 });
        await page.goto(`${address}?theme=${theme}`);
        await exercise(context, page.locator('.cherry-previewer'), theme);
        observations.push({ theme, result: 'native disclosure, summary formatting and five independent default states' });
      }
    }, withBrowser: withCherryTestBrowser });
  console.log(JSON.stringify({ out: upstream.out, observations: upstream.observations.length }));
}

const out = path.resolve(`docs/audit/cherry-details-host-${Date.now()}`);
fs.mkdirSync(out, { recursive: true });
const index = path.join(out, 'index.html');
fs.writeFileSync(index, cherryWorkbenchHtml);
fs.writeFileSync(path.join(out, 'editor.tsx'), cherryWorkbenchEntry(detailFixture, { writing: true }));
const server = await createServer({ optimizeDeps: { entries: [index] },
  server: { host: '127.0.0.1', port: 0, hmr: false, watch: { ignored: ['**/src-tauri/**', '**/docs/audit/**'] } } });
const observations = [];
try {
  await server.listen();
  const address = `http://127.0.0.1:${server.httpServer.address().port}/${path.relative(process.cwd(), index).split(path.sep).join('/')}?layout=writing`;
  await withCherryTestBrowser({ out, address }, async (context) => {
    const { page, screenshot } = context;
    page.setDefaultTimeout(8000);
    const snapshot = () => page.evaluate(() => {
      const { session } = window.editorAcceptance.store.getState();
      return { source: session.draft.content.source, revision: session.expectedRevision, version: session.localVersion };
    });
    for (const [label, theme, width] of [['分栏', 'light', 1200], ['阅读预览', 'dark', 650]]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(address);
      await page.waitForFunction(() => !!window.editorAcceptance?.view());
      await page.evaluate(theme => { document.documentElement.dataset.theme = theme; }, theme);
      await selectMarkdownDisplay(page, label);
      const before = await snapshot();
      const blocks = await exercise(context, page.locator('.markdown-preview-body'), theme);
      const cdp = await page.context().newCDPSession(page);
      const readDisclosure = async expanded => {
        const { nodes } = await cdp.send('Accessibility.getFullAXTree');
        const item = nodes.find(node => node.role?.value === 'DisclosureTriangle' && node.name?.value === 'Extra notes');
        assert.ok(item, 'the native disclosure name must be exactly the authored title, without the visual marker');
        assert.equal(item.properties.find(prop => prop.name === 'expanded')?.value?.value, expanded);
      };
      try {
        await readDisclosure(false);
        await blocks.first().locator('summary').press('Enter');
        await readDisclosure(true);
        await blocks.first().locator('summary').press('Space');
      } finally { await cdp.detach(); }
      assert.equal(before.source, detailFixture);
      assert.deepEqual(await snapshot(), before);
      observations.push({ label, theme, width, result: 'native title and expanded state; mouse and keyboard disclose without a write' });
      if (label === '阅读预览') {
        await page.locator('.markdown-preview-pane').focus();
        await page.keyboard.press('Control+f');
        const query = page.getByRole('textbox', { name: '查找阅读正文' });
        await query.fill('Hidden example needle');
        await blocks.first().getByText('Hidden example needle.').waitFor();
        assert.deepEqual(await blocks.evaluateAll(nodes => nodes.map(node => node.open)), [true, false, false, true, true]);
        assert.equal(await query.evaluate(node => node === document.activeElement), true);
        assert.deepEqual(await snapshot(), before);
        await screenshot('dark-04-reading-search');
        observations.push({ label, result: 'only matched detail opens; search retains focus' });
        await query.press('Escape');
        await blocks.first().locator('summary').press('Space');
        const preview = page.locator('.markdown-preview-body');
        await preview.getByRole('navigation', { name: '自动目录' }).getByRole('link', { name: 'Detail subheading' }).click();
        await blocks.first().getByRole('heading', { name: 'Detail subheading' }).waitFor();
        assert.deepEqual(await snapshot(), before);
        observations.push({ label, result: 'explicit TOC jump opens the matching detail without editing' });
        await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' });
        await blocks.first().locator('summary').focus();
        await screenshot('dark-05-forced-colors');
      }
    }
  });
} finally {
  fs.writeFileSync(path.join(out, 'observations.json'), JSON.stringify(observations, null, 2));
  await server.close();
}
console.log(JSON.stringify({ out, observations: observations.length }));
