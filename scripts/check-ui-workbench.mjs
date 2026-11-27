import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { createServer } from 'vite';
import { fullWorkbenchEntry } from './ui-workbench-fixture.mjs';
import { checkWritingAndCommands, checkReadingPresets } from './ui-workbench-cases.mjs';
import { connectionsEntry, checkConnectionsDialog } from './connections-dialog-cases.mjs';

const runtime = process.env.MOSAICMIND_BROWSER_NODE_MODULES ?? 'docs/audit/browser-runtime/node_modules';
const { chromium } = createRequire(path.resolve(runtime, '__workbench__.cjs'))('playwright');
const out = path.resolve('docs/audit/ui-workbench-' + Date.now());
fs.mkdirSync(out, { recursive: true });
const entry = path.join(out, 'index.html');
fs.writeFileSync(entry, '<!doctype html><html lang="zh"><meta charset="utf-8"><link rel="icon" href="data:,"><div id="root"></div><script type="module" src="./entry.tsx"></script></html>');
const connectionsOnly = process.argv.includes('--connections-dialog');
fs.writeFileSync(path.join(out, 'entry.tsx'), connectionsOnly ? connectionsEntry : fullWorkbenchEntry());
const server = await createServer({ cacheDir: path.join(out, 'vite-cache'), optimizeDeps: { include: connectionsOnly ? ['react', 'react-dom/client', 'react/jsx-dev-runtime', 'zustand', 'zustand/vanilla', 'lucide-react'] : ['@floating-ui/react', '@tiptap/react', '@tiptap/starter-kit'], entries: [entry] }, server: { host: '127.0.0.1', port: 0, hmr: false, watch: { ignored: ['**/src-tauri/**', '**/docs/audit/**'] } } });
await server.listen();
let browser, page;
const errors = [], checks = [];
try {
  browser = await chromium.launch({ channel: 'msedge', args: ['--disable-gpu'] });
  page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(8000);
  const url = `http://127.0.0.1:${server.httpServer.address().port}/` + path.relative(process.cwd(), entry).split(path.sep).join('/');
  // Vite may discover lazy imports on its first navigation. Measure from a clean reload.
  await page.goto(url, { waitUntil: 'networkidle', timeout: 45000 });
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await page.reload();
  const check = (name, value) => { assert.ok(value, name); checks.push(name); };
  const shot = name => page.screenshot({ path: path.join(out, name + '.png') });
  if (connectionsOnly) {
    await checkConnectionsDialog(page, check, shot, process.argv.includes('--connections-dialog-negative-control'));
  } else if (process.argv.includes('--focus-writing-entry')) {
    const { checkFocusWritingEntry } = await import('./focus-writing-entry-cases.mjs');
    await checkFocusWritingEntry(page, check, shot);
    await page.setViewportSize({ width: 760, height: 780 });
    const topbar = page.locator('.topbar');
    const nav = topbar.locator('button[aria-controls="workspace-navigation"]');
    await nav.press('Enter');
    await page.getByRole('dialog', { name: '文档库', exact: true }).waitFor();
    await shot('single-sidebar-toggle-narrow');
    await page.keyboard.press('Escape');
    check('narrow drawer restores keyboard focus to the only sidebar toggle', await nav.evaluate(node => node === document.activeElement && node.getAttribute('aria-expanded') === 'false'));
  } else if (process.argv.includes('--library-drawer')) {
    const { checkLibraryDrawer, checkLibraryDrawerSave } = await import('./library-drawer-cases.mjs');
    await checkLibraryDrawer(page, check, shot, process.argv.includes('--library-drawer-negative-control'));
    await checkLibraryDrawerSave(page, check, shot);
  } else if (process.argv.includes('--library-view-preference')) {
    const { checkLibraryViewPreference } = await import('./library-view-preference-cases.mjs');
    await checkLibraryViewPreference(page, check, shot, process.argv.includes('--library-view-preference-negative-control'));
  } else if (process.argv.includes('--library-tree')) {
    const { checkLibraryTree } = await import('./library-tree-cases.mjs');
    await checkLibraryTree(page, check, shot);
  } else if (process.argv.includes('--library-search-state')) {
    const { checkLibrarySearchState } = await import('./library-search-state-cases.mjs');
    await checkLibrarySearchState(page, check, shot);
  } else if (process.argv.includes('--library-search')) {
    const { checkLibrarySearch } = await import('./library-search-cases.mjs');
    await checkLibrarySearch(page, check, shot, process.argv.includes('--library-search-negative-control'));
  } else if (process.argv.includes('--document-tabs')) {
    if (process.argv.includes('--tabs-icon-negative-control')) await page.addStyleTag({ content: '.document-tab-icon { display: none !important }' });
    const { checkDocumentTabs } = await import('./document-tab-cases.mjs');
    await checkDocumentTabs(page, check, shot);
  } else if (process.argv.includes('--viewport-only')) {
    const { checkWorkspaceViewport } = await import('./check-workspace-viewport.mjs');
    await checkWorkspaceViewport(page, check, shot);
  } else {
    if (!process.argv.includes('--presets-only')) await checkWritingAndCommands(page, check, shot);
    if (!process.argv.includes('--writing-only')) await checkReadingPresets(page, check, shot);
  }
  assert.deepEqual(errors, []);
  console.log(`${checks.length} browser checks passed; ${out}`);
} catch (error) {
  await page?.screenshot({ path: path.join(out, 'failure.png') }).catch(() => {});
  fs.writeFileSync(path.join(out, 'failure.txt'), String(error.stack ?? error));
  throw error;
} finally {
  fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ checks, errors }, null, 2));
  await browser?.close();
  await server.close();
}
