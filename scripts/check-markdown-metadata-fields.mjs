import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { build, preview } from 'vite';
import { withCherryTestBrowser } from './cherry-test-browser.mjs';
import { cherryWorkbenchEntry } from './cherry-workbench-fixture.mjs';
import { cherryWorkbenchHtml } from './cherry-workbench-source.mjs';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';

const fixture = ['---', '# 保留此注释', "title:  '原始标题'  # 保留行尾注释", 'draft: false', 'weight: 1.0', 'tags: [one, two]',
  'details:', '  nested: true', '---', '', '# 正文', '', '保留正文 🧩'].join('\r\n');
const out = path.resolve(`docs/audit/markdown-metadata-fields-${Date.now()}`);
fs.mkdirSync(out, { recursive: true });
const index = path.join(out, 'index.html');
fs.writeFileSync(index, cherryWorkbenchHtml);
fs.writeFileSync(path.join(out, 'editor.tsx'), cherryWorkbenchEntry(fixture, { writing: true }));
const outDir = path.join(out, 'bundle');
// A production fixture avoids Vite's dev prebundle reload on a fresh YAML dependency.
await build({ base: './', logLevel: 'error', build: { outDir, emptyOutDir: false, copyPublicDir: false, rolldownOptions: { input: index } } });
const server = await preview({ base: './', build: { outDir }, preview: { host: '127.0.0.1', port: 0 } });
const checks = [];
try {
  const entryUrl = '/' + path.relative(process.cwd(), index).split(path.sep).join('/');
  const address = `http://127.0.0.1:${server.httpServer.address().port}${entryUrl}?layout=writing`;
  await withCherryTestBrowser({ out, address }, async ({ page, screenshot }) => {
    page.setDefaultTimeout(12_000);
    await page.setViewportSize({ width: 1200, height: 880 });
    await page.goto(address);
    await page.waitForFunction(() => !!window.editorAcceptance?.view());
    const read = () => page.evaluate(() => window.editorAcceptance.store.getState().session.draft.content.source);
    const button = name => page.getByRole('button', { name, exact: true });
    const area = page.getByRole('complementary', { name: '文档元数据', exact: true });
    const field = area.getByRole('combobox', { name: '字段', exact: true });
    const text = area.getByRole('textbox', { name: '字段值', exact: true });
    const open = button('编辑 YAML 字段');
    const check = async (name, run) => { await run(); checks.push(name); await screenshot(name); };
    await selectMarkdownDisplay(page, '分栏');
    await check('01-keyboard-edit', async () => {
      await open.press('Enter');
      assert.deepEqual(await field.locator('option').allTextContents(), ['title', 'draft', 'weight']);
      assert.equal(await text.inputValue(), '原始标题');
      await text.fill("Writer's note 🧩");
      assert.equal(await read(), fixture);
    });
    await check('02-exact-apply-and-undo', async () => {
      await text.press('Enter');
      assert.equal(await read(), fixture.replace("'原始标题'", "'Writer''s note 🧩'"));
      await area.getByText(/Writer''s note/).waitFor();
      await button('撤销编辑').click();
      assert.equal(await read(), fixture);
      await area.getByText(/原始标题/).waitFor();
    });
    await check('03-stale-snapshot', async () => {
      await open.click();
      await text.fill('过期值不能写入');
      await page.evaluate(() => {
        const view = window.editorAcceptance.view();
        view.dispatch({ changes: { from: view.state.doc.length, insert: '\n\n并发更新' } });
      });
      await page.locator('.markdown-preview-body').getByText('并发更新', { exact: true }).waitFor();
      const current = fixture + '\r\n\r\n并发更新';
      await button('应用字段').click();
      await area.getByRole('alert').filter({ hasText: '快照已过期' }).waitFor();
      assert.equal(await text.inputValue(), '过期值不能写入');
      assert.equal(await read(), current);
      await screenshot('03-stale-rejected');
      await button('重新读取').click();
      await field.selectOption('draft');
      await area.getByRole('combobox', { name: '字段值', exact: true }).selectOption('true');
      await button('应用字段').click();
      assert.equal(await read(), current.replace('draft: false', 'draft: true'));
    });
    await check('04-reading-read-only', async () => {
      await selectMarkdownDisplay(page, '阅读预览');
      await area.waitFor();
      assert.equal(await open.count(), 0);
      assert.equal(await area.getByRole('form').count(), 0);
    });
    await check('05-compatible-narrow', async () => {
      await page.setViewportSize({ width: 615, height: 860 });
      await page.evaluate(async () => {
        await window.editorAcceptance.settings.getState().change({ inputMode: 'compatible', sync: false });
        document.documentElement.dataset.theme = 'dark';
      });
      await selectMarkdownDisplay(page, '分栏');
      await open.click();
      await field.selectOption('weight');
      await text.fill('2.5');
      assert.ok(await area.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
      await screenshot('05-compatible-edit');
      await button('应用字段').click();
      assert.match(await read(), /weight: 2\.5\r\ntags: \[one, two\]/u);
    });
    await check('06-duplicate-keys-refused', async () => {
      await page.evaluate(() => {
        const view = window.editorAcceptance.view();
        const from = view.state.doc.toString().indexOf('draft:');
        view.dispatch({ changes: { from, insert: 'title: duplicate\n' } });
      });
      await area.getByText(/title: duplicate/u).waitFor();
      const before = await read();
      await open.click();
      await area.getByRole('alert').filter({ hasText: '重复键' }).waitFor();
      assert.equal(await button('应用字段').count(), 0);
      assert.equal(await read(), before);
    });
  });
} finally {
  fs.writeFileSync(path.join(out, 'checks.json'), JSON.stringify(checks, null, 2));
  await new Promise((resolve, reject) => server.httpServer.close(error => error ? reject(error) : resolve()));
}
console.log(`${checks.length} YAML field scenarios passed; evidence: ${out}`);
