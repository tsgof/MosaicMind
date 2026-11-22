import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createServer } from 'vite';
import { withCherryTestBrowser } from './cherry-test-browser.mjs';

const base = 'docs/audit/cherry-w07-upstream';
const upstream = path.resolve(process.argv[2] ?? 'docs/audit/cherry-source-gap-2026-11-20/upstream');
const commit = '3a5868d51ce28634cafbf4259e4ff6e3eb36fb57';
const readUpstream = (file) => execFileSync('git', ['-C', upstream, 'show', `${commit}:packages/client/src/${file}`]);
assert.equal(execFileSync('git', ['-C', upstream, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(), commit);
for (const name of ['kit', 'theme-nord', 'plugin-block']) {
  const manifest = path.join(base, 'node_modules', '@milkdown', name, 'package.json');
  assert.ok(fs.existsSync(manifest), 'Install the isolated pinned dependencies per markdown-block-handle-w07.md.');
  assert.equal(JSON.parse(fs.readFileSync(manifest, 'utf8')).version, '7.22.0');
}
for (const file of [
  'components/composables/milkdown/blockHandle.ts',
  'styles/app.css',
  'styles/milkdown-plugins.css',
]) {
  fs.writeFileSync(path.join(base, path.basename(file)), readUpstream(file));
}
fs.writeFileSync(
  path.join(base, 'index.html'),
  `<!DOCTYPE html>
<html lang="zh-CN"><meta charset="utf-8"><title>Cherry desktop Milkdown W07 probe</title><link rel="icon" href="data:,"><body class="engine-milkdown"><main class="app-container"><div class="editor-container"><div id="milkdown-editor"></div></div></main><script type="module" src="./entry.ts"></script></body></html>`,
);
fs.writeFileSync(
  path.join(base, 'entry.ts'),
  `
import { Editor, defaultValueCtx, editorViewOptionsCtx, rootCtx } from '@milkdown/kit/core';
import { commonmark } from '@milkdown/kit/preset/commonmark';
import { gfm } from '@milkdown/kit/preset/gfm';
import { history } from '@milkdown/kit/plugin/history';
import { cursor } from '@milkdown/kit/plugin/cursor';
import { trailing } from '@milkdown/kit/plugin/trailing';
import { nord } from '@milkdown/theme-nord';
import '@milkdown/theme-nord/style.css';
import './app.css';
import './milkdown-plugins.css';
import { attachBlockHandle, block } from './blockHandle';

document.body.dataset.cherryTheme = new URLSearchParams(location.search).get('theme') ?? 'light';
const editor = await Editor.make().config(ctx => {
  ctx.set(rootCtx, document.querySelector('#milkdown-editor')!);
  ctx.set(defaultValueCtx, '# First heading\\n\\nAlpha marker.\\n\\nBeta marker.\\n\\nGamma marker.\\n');
  ctx.set(editorViewOptionsCtx, { attributes: { class: 'milkdown-editor-root' } });
}).config(nord).use(commonmark).use(gfm).use(history).use(cursor).use(trailing).use(block).create();
editor.action(ctx => attachBlockHandle(ctx));
`,
);

const out = path.resolve(`${base}/run-${Date.now()}`);
fs.mkdirSync(out);
const server = await createServer({
  configFile: false,
  root: base,
  optimizeDeps: { entries: ['index.html'] },
  server: { host: '127.0.0.1', port: 0, hmr: false, watch: null },
});
try {
  await server.listen();
  const address = `http://127.0.0.1:${server.httpServer.address().port}/index.html`;
  await withCherryTestBrowser({ out, address }, async ({ page, screenshot }) => {
    page.setDefaultTimeout(5000);
    await page.setViewportSize({ width: 1200, height: 900 });
    const handle = page.locator('.milkdown-block-handle');
    const menu = page.locator('.milkdown-block-menu');
    const results = {};
    const snapshot = () => page.locator('.milkdown .ProseMirror').innerHTML();
    const alpha = page.getByText('Alpha marker.', { exact: true });
    const heading = page.getByRole('heading', { name: 'First heading' });
    for (const theme of ['light', 'dark']) {
      await page.goto(`${address}?theme=${theme}`);
      await alpha.hover();
      await page.locator('.milkdown-block-handle[data-show=true]').waitFor({ state: 'attached' });
      assert.equal(await handle.evaluate((el) => getComputedStyle(el).display), 'none');
      assert.equal(await handle.boundingBox(), null);
      assert.equal(await menu.count(), 0);
      await screenshot(`upstream-hidden-${theme}`);
    }
    // Diagnostic only: remove the hiding effect without changing upstream CSS or handler files.
    await page.addStyleTag({ content: '.milkdown-block-handle[data-show=true] { display:inline-flex !important; }' });
    async function open(block) {
      await block.hover();
      await handle.click();
      await menu.waitFor();
    }
    await open(alpha);
    assert.deepEqual(await menu.locator('.milkdown-block-menu-item').allTextContents(), [
      '转为段落',
      '转为引用',
      '复制段落',
      '删除段落',
    ]);
    await screenshot('diagnostic-menu');
    assert.equal(await handle.getAttribute('draggable'), 'true');
    await page.mouse.click(10, 10);
    assert.equal(await menu.count(), 0);
    await open(alpha);
    await menu.getByText('复制段落').click();
    assert.equal(await alpha.count(), 2);
    results.duplicate = await snapshot();
    await screenshot('diagnostic-duplicate');
    await open(alpha.nth(1));
    await menu.getByText('删除段落').click();
    assert.equal(await alpha.count(), 1);
    results.delete = await snapshot();
    await screenshot('diagnostic-delete');
    await open(alpha);
    await menu.getByText('转为引用').click();
    await page.locator('.milkdown blockquote').waitFor();
    results.quote = await page.locator('.milkdown blockquote').innerText();
    await screenshot('diagnostic-quote');
    await open(heading);
    await menu.getByText('转为段落').click();
    results.paragraph = await snapshot();
    results.headingRemained = await heading.count() > 0;
    await screenshot('diagnostic-paragraph');
    await page.goto(`${address}?theme=light`);
    await page.addStyleTag({ content: '.milkdown-block-handle[data-show=true] { display:inline-flex !important; }' });
    const gamma = page.getByText('Gamma marker.', { exact: true });
    await gamma.hover();
    await handle.dragTo(alpha, { targetPosition: { x: 18, y: 1 } });
    results.drag = await snapshot();
    const paragraphs = await page.locator('.milkdown .ProseMirror > p').allTextContents();
    fs.writeFileSync(
      path.join(out, 'result.json'),
      JSON.stringify({ upstreamHidden: ['light', 'dark'], diagnostic: results, paragraphs }, null, 2),
    );
    await screenshot('diagnostic-drag');
    assert.deepEqual(paragraphs.filter(Boolean), ['Gamma marker.', 'Alpha marker.', 'Beta marker.']);
    // Diagnostic only: provider.active can vary with the physical mouse path; record the actual target.
  });
} finally {
  console.log(out);
  await server.close();
}
