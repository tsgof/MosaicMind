import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createServer } from 'vite';
import { withCherryTestBrowser } from './cherry-test-browser.mjs';
import { cherryWorkbenchEntry } from './cherry-workbench-fixture.mjs';
import { cherryWorkbenchHtml } from './cherry-workbench-source.mjs';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';

const table = '| 类别 | 数值 |\r\n| --- | --- |\r\n| 一月 | 4 |\r\n| 二月 | 6 |';
const snapshot = '```mermaid\r\nxychart\r\n    x-axis ["一月", "二月"]\r\n    bar [4, 6]\r\n```';
const fixture = [table, snapshot, '保留正文'].join('\r\n\r\n');
const out = path.resolve(`docs/audit/markdown-table-chart-linked-${Date.now()}`);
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
console.log(`${checks.length} linked chart checks; evidence: ${out}`);

async function exercise({ page, address, screenshot }) {
  page.setDefaultTimeout(15000);
  await page.setViewportSize({ width: 1200, height: 900 });
  await page.goto(address);
  await page.waitForFunction(() => !!window.editorAcceptance?.view());
  const read = () => page.evaluate(() => window.editorAcceptance.store.getState().session.draft.content.source);
  const check = async (name, run) => { await run(); checks.push(name); await screenshot(name); };
  const button = name => page.getByRole('button', { name, exact: true });
  const open = async () => {
    await button('图示').click();
    await button('从文中表格制图…').click();
    await page.getByRole('button', { name: /类别 \/ 数值/ }).click();
  };
  const picture = page.getByRole('img', { name: '表格联动图表', exact: true });
  const independent = page.getByRole('img', { name: 'Mermaid 图表', exact: true });
  const pixels = image => image.evaluate(async el => {
    await el.decode();
    const canvas = document.createElement('canvas');
    canvas.width = 180; canvas.height = 100;
    canvas.getContext('2d').drawImage(el, 0, 0, 180, 100);
    return canvas.toDataURL();
  });
  const waitForPixels = same => page.waitForFunction(({ same, baseline }) => {
    const live = document.querySelector('img[alt="表格联动图表"]');
    if (!live?.complete || !live.naturalWidth) return false;
    const canvas = document.createElement('canvas');
    canvas.width = 180; canvas.height = 100;
    canvas.getContext('2d').drawImage(live, 0, 0, 180, 100);
    return (canvas.toDataURL() === baseline) === same;
  }, { same, baseline });
  let bound, baseline;
  await check('01-preview', async () => {
    await open();
    const mode = page.getByRole('combobox', { name: '更新方式' });
    assert.equal(await mode.inputValue(), 'snapshot');
    await mode.selectOption('linked');
    await button('预览图表').click();
    await page.getByRole('img', { name: /表格数据图表预览/ }).waitFor();
    assert.equal(await read(), fixture);
  });
  await check('02-insert-and-render', async () => {
    await button('插入联动图表').press('Enter');
    bound = await read();
    const block = /\r\n\r\n```table-chart\r\n[^\r\n]+\r\n```\r\n/u;
    assert.match(bound, block);
    assert.equal(bound.replace(block, ''), fixture);
    await button('关闭表格编辑').click();
    await selectMarkdownDisplay(page, '分栏');
    await picture.waitFor();
    baseline = await pixels(independent);
    assert.equal(await pixels(picture), baseline);
  });
  const change = async value => {
    await open();
    await page.getByRole('textbox', { name: '第1行 第2列', exact: true }).fill(value);
    await button('应用到正文').click();
    await button('关闭表格编辑').click();
  };
  await check('03-applied-grid-update', async () => {
    await change('13');
    assert.equal(await read(), bound.replace('一月 | 4', '一月 | 13'));
    await waitForPixels(false);
    assert.notEqual(await pixels(picture), baseline);
    assert.equal(await pixels(independent), baseline);
  });
  await check('04-undo-and-redo', async () => {
    await button('撤销编辑').click();
    assert.equal(await read(), bound);
    await waitForPixels(true);
    assert.equal(await pixels(picture), baseline);
    await button('重做编辑').click();
    assert.equal(await read(), bound.replace('一月 | 4', '一月 | 13'));
  });
  await check('05-invalid-source-and-recovery', async () => {
    await page.evaluate(() => {
      const view = window.editorAcceptance.view();
      const source = view.state.doc.toString();
      const from = source.indexOf('13 |');
      view.dispatch({ changes: { from, to: from + 2, insert: '待填' } });
    });
    await page.getByText(/联动图表暂不可用.*普通数字/).waitFor();
    assert.equal(await picture.count(), 0);
    await screenshot('05-invalid-source');
    await button('撤销编辑').click();
    await waitForPixels(false);
    assert.notEqual(await pixels(picture), baseline);
    assert.equal(await pixels(independent), baseline);
  });
  await check('06-reading-preview', async () => {
    await selectMarkdownDisplay(page, '阅读预览');
    await waitForPixels(false);
    assert.equal(await pixels(independent), baseline);
  });
}
