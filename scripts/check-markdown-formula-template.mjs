import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createServer } from 'vite';
import { cherryWorkbenchEntry } from './cherry-workbench-fixture.mjs';
import { cherryWorkbenchHtml } from './cherry-workbench-source.mjs';
import { withCherryTestBrowser } from './cherry-test-browser.mjs';

const fixture = 'Keep this text\n\nSecond paragraph';
const out = path.resolve(`docs/audit/markdown-formula-template-${Date.now()}`);
fs.mkdirSync(out, { recursive: true });
const index = path.join(out, 'index.html');
fs.writeFileSync(index, cherryWorkbenchHtml);
fs.writeFileSync(path.join(out, 'editor.tsx'), cherryWorkbenchEntry(fixture, { writing: true, switchDocuments: true }));
const server = await createServer({ optimizeDeps: { entries: [index] }, server: {
  host: '127.0.0.1', port: 0, hmr: false, watch: { ignored: ['**/src-tauri/**', '**/docs/audit/**'] },
} });
const checks = [];
const check = (name, condition) => { assert.ok(condition, name); checks.push(name); };
try {
  await server.listen();
  const address = `${server.resolvedUrls.local[0]}${path.relative(process.cwd(), index).split(path.sep).join('/')}?layout=writing`;
  await withCherryTestBrowser({ out, address }, exercise);
} finally {
  fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ checks }, null, 2));
  await server.close();
  console.log(`${checks.length} formula template checks; evidence: ${out}`);
}

async function exercise({ page, address, screenshot }) {
  await page.setViewportSize({ width: 1200, height: 760 });
  await page.goto(address);
  await page.evaluate(() => { document.documentElement.dataset.theme = 'light'; });
  const opener = page.getByRole('button', { name: '插入', exact: true });
  const panel = page.getByRole('group', { name: '公式模板选择器' });
  const categories = panel.getByRole('navigation', { name: '公式主分类' });
  const source = () => page.evaluate(() => window.editorAcceptance.store.getState().session.draft.content.source);
  const selectSource = (anchor, head = anchor) => page.evaluate(({ anchor, head }) => {
    const view = window.editorAcceptance.view(); view.focus(); view.dispatch({ selection: { anchor, head } });
  }, { anchor, head });
  const open = async () => {
    await opener.click();
    await page.getByRole('button', { name: '公式模板…', exact: true }).click();
    await panel.waitFor();
  };
  const focus = locator => locator.evaluate(node => document.activeElement === node);
  await opener.waitFor();
  await selectSource(0, 14);
  await open();
  check('opening has no write and focuses the first category', await source() === fixture && await focus(categories.getByRole('button', { name: '快捷工具' })));
  await screenshot('01-shortcuts');
  await categories.getByRole('button', { name: '公式模板' }).click();
  await screenshot('02-algebra');
  await panel.getByRole('button', { name: '斜边根式' }).focus();
  await page.keyboard.press('Enter');
  await panel.waitFor({ state: 'hidden' });
  check('keyboard applies exact formula and keeps selected prose', (await source()).startsWith(String.raw`Keep this text $\sqrt{u^2+v^2}$`));
  await page.keyboard.press('Control+z');
  check('single undo restores original source', await source() === fixture);
  await open();
  await page.keyboard.press('Escape');
  await panel.waitFor({ state: 'hidden' });
  check('Escape restores focus and does not write', await focus(opener) && await source() === fixture);
  await open();
  await page.evaluate(() => window.editorAcceptance.view().dispatch({ selection: { anchor: 3 } }));
  await panel.getByRole('button', { name: '乘号' }).click();
  await panel.waitFor({ state: 'hidden' });
  check('changed selection cannot write', await source() === fixture);
  await page.getByRole('status').filter({ hasText: '正文或选区已变化，未插入公式。请重新打开模板。' }).waitFor();
  await page.evaluate(async () => {
    document.documentElement.dataset.theme = 'dark';
    await window.editorAcceptance.settings.getState().change({ inputMode: 'compatible' });
  });
  await page.setViewportSize({ width: 500, height: 620 });
  const native = page.locator('.markdown-native-input');
  await native.focus();
  await native.press('Control+End');
  await open();
  await categories.getByRole('button', { name: '公式模板' }).click();
  await panel.getByRole('button', { name: '矩阵', exact: true }).click();
  const bounds = await panel.boundingBox();
  check('dark narrow picker stays within viewport', bounds && bounds.x >= 0 && bounds.x + bounds.width <= 500 && bounds.y >= 0 && bounds.y + bounds.height <= 620);
  await screenshot('03-narrow-matrix');
  await panel.getByRole('button', { name: '单位矩阵' }).click();
  check('compatible input applies the matrix as a block', (await source()).includes('\n\n$$\n\\begin{pmatrix}\n1 & 0'));
  check('compatible input receives focus after insertion', await focus(native));
  await native.press('Control+z');
  check('compatible undo restores original source', await source() === fixture);
  await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' });
  await open();
  await screenshot('04-forced-colors');
  await categories.getByRole('button', { name: '快捷工具' }).press('Escape');
  await panel.waitFor({ state: 'hidden' });
  check('high contrast and reduced motion preserve keyboard exit', await panel.count() === 0 && await focus(opener));
}
