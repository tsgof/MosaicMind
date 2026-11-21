import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { build, preview } from 'vite';
import { withCherryTestBrowser } from './cherry-test-browser.mjs';
import { checkHistoryLineDiff } from './history-diff-browser-cases.mjs';
import {
  algorithmCases, historical, mosaicHistoryEntry, upstreamHistoryEntry,
} from './cherry-history-fixture.mjs';

const negative = process.argv.includes('--negative-hide-tail');
const upstream = path.resolve(process.argv.slice(2).find(arg => !arg.startsWith('--')) ?? 'docs/audit/cherry-source-gap-2026-11-20/upstream');
const pinned = '3a5868d51ce28634cafbf4259e4ff6e3eb36fb57';
assert.equal(execFileSync('git', ['-C', upstream, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(), pinned);
const client = path.join(upstream, 'packages/client');
const upstreamFiles = ['src/components/ui/VersionHistoryDialog.tsx', 'src/components/ui/ui.css', 'src/styles/global.css',
  'src/services/localVersions.ts', 'src/utils/diffLines.ts', 'src/utils/myersDiff.ts'];
for (const file of upstreamFiles) {
  assert.deepEqual(fs.readFileSync(path.join(client, file), 'utf8').replaceAll('\r\n', '\n'),
    execFileSync('git', ['-C', upstream, 'show', `${pinned}:packages/client/${file}`], { encoding: 'utf8' }).replaceAll('\r\n', '\n'),
    `Upstream fixture must run unmodified ${file}`);
}
const vue = path.resolve('docs/audit/cherry-history-runtime/node_modules/vue');
assert.equal(JSON.parse(fs.readFileSync(path.join(vue, 'package.json'), 'utf8')).version, '3.5.34');
const out = path.resolve(`docs/audit/cherry-history-baseline-${Date.now()}`);
fs.mkdirSync(out, { recursive: true });
const write = (name, text) => fs.writeFileSync(path.join(out, name), text);
for (const entry of ['upstream', 'mosaic']) {
  write(`${entry}.html`, `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>R06 ${entry}</title><link rel="icon" href="data:,"><div id="root"></div><script type="module" src="./${entry}.tsx"></script></html>`);
}
write('disk.ts', `export const fixtureDisk = { value: '' };
export async function readTextFile(file: string) {
  if (!['/synthetic/history.md', '/synthetic/long.md'].includes(file)) throw Error('Unexpected synthetic path');
  return fixtureDisk.value;
}`);
write('dialog.ts', 'export function ask() { throw Error("Read-only browser probe: no deletion or maintenance"); }');
write('upstream.tsx', upstreamHistoryEntry(client.replaceAll('\\', '/') + '/src', path.join(out, 'disk.ts').replaceAll('\\', '/')));
write('mosaic.tsx', mosaicHistoryEntry());
const buildDir = path.join(out, 'browser');
await build({
  logLevel: 'warn',
  plugins: negative ? [{
    name: 'r06-negative-hide-tail', enforce: 'pre', transform(code, id) {
      if (!id.replaceAll('\\', '/').endsWith('/src/services/noteHistoryLines.ts')) return;
      const anchor = 'else for (const raw of value) rows.push({ kind, raw });';
      assert.ok(code.includes(anchor), 'negative mutation must be applied');
      return code.replace(anchor, 'else for (const raw of value) if (!raw.includes("末行被改动")) rows.push({ kind, raw });');
    },
  }] : [],
  define: { __VUE_OPTIONS_API__: 'true', __VUE_PROD_DEVTOOLS__: 'false', __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: 'false' },
  resolve: { alias: { vue: path.join(vue, 'dist/vue.runtime.esm-bundler.js'), '@tauri-apps/plugin-fs': path.join(out, 'disk.ts'), '@tauri-apps/plugin-dialog': path.join(out, 'dialog.ts') } },
  build: { outDir: buildDir, emptyOutDir: false, rolldownOptions: {
    input: [path.join(out, 'upstream.html'), path.join(out, 'mosaic.html')],
  } },
});
const server = await preview({
  build: { outDir: buildDir }, preview: { host: '127.0.0.1', port: 19909, strictPort: true },
});
const observations = [];
try {
  const address = `http://127.0.0.1:19909/${path.relative(process.cwd(), out).replaceAll('\\', '/')}/`;
  await withCherryTestBrowser({ out, address }, async ({ page, screenshot }) => {
    page.setDefaultTimeout(8_000);
    await page.setViewportSize({ width: 1200, height: 760 });
    await page.goto(address + 'upstream.html');
    const openUpstream = async () => {
      await page.getByRole('button', { name: '打开本地历史版本' }).click();
      await page.locator('.dialog-overlay').waitFor();
      await page.waitForFunction(() => !document.querySelector('.dialog-overlay')?.classList.contains('dialog-fade-enter-active'));
    };
    const panel = page.locator('.version-preview');
    const rows = panel.locator('.diff-line');
    await openUpstream();
    await rows.first().waitFor();
    const summary = page.locator('[title="相对于磁盘上的当前文件内容"]');
    assert.equal(await summary.textContent(), '+2-2');
    assert.deepEqual(await rows.evaluateAll(nodes => nodes.filter(node => !node.classList.contains('equal')).map(node => node.textContent)), [
      '- 第一处：新标题', '+ 第一处：旧标题', '- 第二处：新说明', '+ 第二处：旧说明',
    ]);
    assert.equal(await rows.count(), 18);
    observations.push({ name: 'upstream summary, two spaced replacements and all unchanged lines', direction: 'disk → historical', rowCount: await rows.count() });
    await screenshot('01-cherry-rows-light');
    const raw = panel.getByRole('button', { name: '原文' });
    await raw.focus();
    await raw.press('Enter');
    assert.equal(await panel.locator('.version-preview-body').textContent(), historical);
    assert.equal(await summary.count(), 0);
    await screenshot('02-cherry-original');
    await panel.getByRole('button', { name: '差异' }).press('Enter');
    await rows.first().waitFor();
    await page.keyboard.press('Escape');
    assert.equal(await panel.isVisible(), true, 'the pinned dialog does not bind Escape itself');
    assert.deepEqual(await page.evaluate(() => window.historyProbe.applied), []);
    observations.push({ name: 'upstream keyboard buttons switch read-only view; Esc is not implemented by dialog itself' });

    const lines = await page.evaluate(cases => cases.map(([name, before, after]) => {
      const { diffLines, summarizeDiff } = window.historyProbe;
      const rows = diffLines(before, after);
      return { name, rows, summary: summarizeDiff(rows), exactReconstruction:
        rows.filter(row => row.type !== 'insert').map(row => row.text).join('\n') === before &&
        rows.filter(row => row.type !== 'delete').map(row => row.text).join('\n') === after };
    }), algorithmCases);
    const reconstruction = Object.fromEntries(lines.map(line => [line.name, line.exactReconstruction]));
    // Preserve exact output for determining if the upstream line algorithm is transferable.
    assert.equal(reconstruction.sparse, true);
    assert.equal(reconstruction.crlf, true);
    observations.push({ name: 'unmodified upstream algorithm edge cases', reconstruction, cases: lines });
    const corpus = await page.evaluate(() => {
      const samples = [''];
      for (let n = 1; n <= 4; n++) for (let bits = 0; bits < 2 ** n; bits++) {
        samples.push(Array.from({ length: n }, (_, bit) => (bits & (1 << bit)) ? 'a' : 'b').join('\n'));
      }
      let mismatch = 0;
      const examples = [];
      for (const before of samples) for (const after of samples) {
        const rows = window.historyProbe.diffLines(before, after);
        const actualBefore = rows.filter(row => row.type !== 'insert').map(row => row.text).join('\n');
        const actualAfter = rows.filter(row => row.type !== 'delete').map(row => row.text).join('\n');
        if (before === actualBefore && after === actualAfter) continue;
        mismatch++;
        if (examples.length < 6) examples.push({ before, after, actualBefore, actualAfter, rows });
      }
      return { cases: samples.length ** 2, mismatch, examples };
    });
    assert.equal(corpus.cases, 961);
    assert.equal(corpus.mismatch, 22, 'pinned unmodified line diff lost or misordered lines in these cases');
    observations.push({ name: 'repeat-heavy short sequence corpus', ...corpus });

    await page.goto(address + 'upstream.html?fixture=long');
    await openUpstream();
    await rows.first().waitFor();
    assert.equal(await rows.count(), 5_000);
    assert.equal(await rows.filter({ hasText: '末行被改动' }).count(), 0);
    assert.match(await panel.locator('.version-preview-body').textContent(), /仅显示前 5000 行差异（共 5003 行）/u);
    await screenshot('03-cherry-cap');
    observations.push({ name: 'upstream DOM cap hides tail edit despite counting it', rowCount: await rows.count() });
    await page.setViewportSize({ width: 560, height: 650 });
    await page.goto(address + 'upstream.html?theme=dark');
    await openUpstream();
    await rows.first().waitFor();
    assert.ok(await page.locator('.version-history-dialog').evaluate(node => node.getBoundingClientRect().width > innerWidth));
    await screenshot('04-cherry-dark-narrow');
    observations.push({ name: 'upstream desktop minimum width exceeds narrow viewport' });

    await checkHistoryLineDiff({ page, address, screenshot, observations });
  });
} finally {
  write('observations.json', JSON.stringify({ pinned, negative, observations }, null, 2));
  await new Promise((resolve, reject) => server.httpServer.close(error => error ? reject(error) : resolve()));
  console.log(`${observations.length} R06 comparison observations; evidence: ${out}`);
}
