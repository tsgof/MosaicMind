import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createServer } from 'vite';
import { withCherryTestBrowser } from './cherry-test-browser.mjs';
import { cherryWorkbenchEntry } from './cherry-workbench-fixture.mjs';
import { cherryWorkbenchHtml } from './cherry-workbench-source.mjs';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';

const table = '| 类别 | 数值 |\r\n| --- | --- |\r\n| 一月 | 4 |\r\n| 二月 | 6 |';
const axis = '\r\n    x-axis ["一月", "二月"]\r\n';
const fence = body => `\`\`\`mermaid\r\n${body}\r\n\`\`\``;
const first = fence('xychart' + axis + '    bar [9, 1]');
const second = fence('xychart' + axis + '    line [4, 6]');
const custom = fence('xychart\r\n    title "Custom"' + axis + '    line [4, 6]');
const fixture = [table, first, second, custom, '保留正文', first].join('\r\n\r\n');
const out = path.resolve(`docs/audit/markdown-table-chart-refresh-${Date.now()}`);
fs.mkdirSync(out, { recursive: true });
const index = path.join(out, 'index.html');
fs.writeFileSync(index, cherryWorkbenchHtml);
fs.writeFileSync(path.join(out, 'editor.tsx'), cherryWorkbenchEntry(fixture, { writing: true }));
const server = await createServer({ optimizeDeps: { entries: [index] }, server: {
  host: '127.0.0.1', port: 0, hmr: false, watch: { ignored: ['**/src-tauri/**', '**/docs/audit/**'] },
} });
const checks = [];
try {
  await server.listen();
  const address = `http://127.0.0.1:${server.httpServer.address().port}/${path.relative(process.cwd(), index).split(path.sep).join('/')}?layout=writing`;
  await withCherryTestBrowser({ out, address }, exercise);
} finally {
  fs.writeFileSync(path.join(out, 'checks.json'), JSON.stringify(checks, null, 2));
  await server.close();
}
console.log(`${checks.length} chart refresh checks; evidence: ${out}`);

async function exercise({ page, address, screenshot }) {
  page.setDefaultTimeout(10000);
  await page.setViewportSize({ width: 1200, height: 900 });
  await page.goto(address);
  await page.waitForFunction(() => !!window.editorAcceptance?.view());
  const read = () => page.evaluate(() => {
    const session = window.editorAcceptance.store.getState().session;
    return { source: session.draft.content.source, version: session.localVersion };
  });
  const check = async (name, run) => { await run(); checks.push(name); await screenshot(name); };
  const button = name => page.getByRole('button', { name, exact: true });
  const combo = name => page.getByRole('combobox', { name, exact: true });
  const dest = combo('图表位置');
  const open = async () => {
    await button('图示').click();
    await button('从文中表格制图…').click();
    await page.getByRole('button', { name: /类别 \/ 数值/ }).click();
  };
  const after = page.getByRole('img', { name: '表格数据图表预览，原始数据见下方明细', exact: true });
  const before = page.getByRole('img', { name: '原图表', exact: true });
  const confirm = button('确认替换图表');
  const beforeChange = await read();
  await check('01-targets', async () => {
    await open();
    assert.deepEqual(await dest.locator('option').allTextContents(), ['在表格下方插入新图表', '替换第 6 行 · 柱图', '替换第 12 行 · 折线图']);
    assert.equal(await dest.inputValue(), 'insert');
    await dest.selectOption({ label: '替换第 12 行 · 折线图' });
    assert.equal(await combo('图表类型').inputValue(), 'line');
    assert.equal(await confirm.isDisabled(), true);
    assert.deepEqual(await read(), beforeChange);
  });
  await check('02-no-change', async () => {
    await button('预览图表').click();
    await page.getByText('图表已与当前数据一致，无需替换。', { exact: true }).waitFor();
    assert.equal(await confirm.isDisabled(), true);
    assert.deepEqual(await read(), beforeChange);
  });
  const previewFirst = async () => {
    await dest.selectOption({ label: '替换第 6 行 · 柱图' });
    await button('预览图表').click();
    await after.waitFor(); await before.waitFor();
    if (process.argv.includes('--negative-identical-previews')) await after.evaluate(el => {
      el.src = el.closest('.table-chart-comparison').querySelector('img').src;
    });
    await page.waitForFunction(() => [...document.querySelectorAll('.table-chart-comparison img')].every(el => el.complete && el.naturalWidth));
    const pixelDelta = await page.locator('.table-chart-comparison').evaluate(el => {
      const canvas = document.createElement('canvas'); canvas.width = 200; canvas.height = 110;
      const context = canvas.getContext('2d');
      const sample = img => {
        context.clearRect(0, 0, canvas.width, canvas.height);
        context.drawImage(img, 0, 0, canvas.width, canvas.height);
        return context.getImageData(0, 0, canvas.width, canvas.height).data;
      };
      const [first, second] = [...el.querySelectorAll('img')].map(sample);
      return first.filter((value, i) => Math.abs(value - second[i]) > 40).length;
    });
    assert.ok(pixelDelta > 100, `pixel delta ${pixelDelta}`);
    assert.equal(await confirm.isEnabled(), true);
  };
  await check('03-before-after', async () => {
    await previewFirst();
    assert.deepEqual(await read(), beforeChange);
    await after.scrollIntoViewIfNeeded();
  });
  await check('04-cancel-narrow', async () => {
    await page.setViewportSize({ width: 500, height: 850 });
    await page.evaluate(() => { document.documentElement.dataset.theme = 'light'; });
    await after.scrollIntoViewIfNeeded();
    assert.equal(await after.evaluate(el => el.getBoundingClientRect().right <= innerWidth), true);
    await screenshot('04-preview-narrow');
    await button('由此表制图').click();
    assert.equal(await confirm.count(), 0);
    assert.deepEqual(await read(), beforeChange);
  });
  await check('05-stale-preview', async () => {
    await button('由此表制图').click(); await previewFirst();
    await page.evaluate(() => {
      const view = window.editorAcceptance.view();
      view.dispatch({ changes: { from: view.state.doc.length, insert: '\n\n外部更改' } });
    });
    assert.equal(await confirm.isDisabled(), true);
    assert.equal((await read()).source.includes(first), true);
    await button('关闭表格编辑').click();
    await button('撤销编辑').click();
    assert.equal((await read()).source, fixture);
  });
  await check('06-confirm', async () => {
    await page.setViewportSize({ width: 1200, height: 900 });
    await open(); await previewFirst();
    await confirm.press('Enter');
    assert.equal((await read()).source, fixture.replace(first, first.replace('bar [9, 1]', 'bar [4, 6]')));
    await page.getByText('已替换选定图表，可在编辑器中一次撤销。', { exact: true }).waitFor();
  });
  await check('07-undo', async () => {
    await button('关闭表格编辑').click();
    await button('撤销编辑').click();
    assert.equal((await read()).source, fixture);
    await selectMarkdownDisplay(page, '分栏');
    await page.locator('.markdown-preview-body .markdown-mermaid img').first().waitFor();
    assert.equal(await page.locator('.markdown-preview-body .markdown-mermaid img').count(), 4);
  });
  await check('08-current-applied-data', async () => {
    await open();
    await page.getByRole('textbox', { name: '第1行 第2列', exact: true }).fill('9');
    assert.equal(await dest.count(), 0, 'staged grid edits must be applied first');
    assert.equal((await read()).source, fixture);
    await button('应用到正文').click();
    const editedTable = fixture.replace('一月 | 4', '一月 | 9');
    assert.equal((await read()).source, editedTable, 'applying table changes does not update any chart');
    if (await button('由此表制图').getAttribute('aria-expanded') === 'false') await button('由此表制图').click();
    await previewFirst();
    await page.getByText('查看数据明细', { exact: true }).click();
    await page.getByText('一月：9', { exact: true }).waitFor();
    await confirm.press('Enter');
    assert.equal((await read()).source, editedTable.replace(first, first.replace('bar [9, 1]', 'bar [9, 6]')));
    await button('关闭表格编辑').click();
    await button('撤销编辑').click();
    assert.equal((await read()).source, editedTable, 'undo must not roll back an already applied table edit');
  });
}
