import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { build, preview } from 'vite';
import { withCherryTestBrowser } from './cherry-test-browser.mjs';
import { cherryWorkbenchEntry } from './cherry-workbench-fixture.mjs';
import { cherryWorkbenchHtml } from './cherry-workbench-source.mjs';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';

const table = '| 横轴 | 纵轴 | 大小 | 分组 |\r\n| --- | --- | --- | --- |\r\n| 10 | 20 | 5 | 甲 |\r\n| 20 | 10 | 8 | 乙 |\r\n| 28 | 25 | 9 | 甲 |';
const fixture = table + '\r\n\r\n保留正文';
const out = path.resolve(`docs/audit/markdown-table-scatter-${Date.now()}`);
fs.mkdirSync(out, { recursive: true });
const index = path.join(out, 'index.html');
fs.writeFileSync(index, cherryWorkbenchHtml);
fs.writeFileSync(path.join(out, 'editor.tsx'), cherryWorkbenchEntry(fixture, { writing: true }) + `
import { convertMarkdownExport } from '/src/services/markdownFormatExport';
window.scatterHtml = async source => new TextDecoder().decode((await convertMarkdownExport(source, '', 'html')).data);
`);
const dist = path.join(out, 'dist');
await build({ root: out, configFile: path.resolve('vite.config.ts'), resolve: { alias: { '/src': path.resolve('src') } }, build: { outDir: dist, emptyOutDir: false } });
const server = await preview({ root: out, configFile: path.resolve('vite.config.ts'), build: { outDir: dist },
  preview: { host: '127.0.0.1', port: 0 } });
const checks = [];
try {
  const address = `http://127.0.0.1:${server.httpServer.address().port}/index.html?layout=writing`;
  await withCherryTestBrowser({ out, address }, exercise);
} finally {
  fs.writeFileSync(path.join(out, 'checks.json'), JSON.stringify(checks, null, 2));
  await new Promise(resolve => server.httpServer.close(resolve));
}
console.log(`${checks.length} scatter checks; evidence: ${out}`);

async function exercise({ page, address, screenshot }) {
  await page.setViewportSize({ width: 1200, height: 900 });
  await page.goto(address);
  await page.waitForFunction(() => !!window.editorAcceptance?.view());
  const read = () => page.evaluate(() => window.editorAcceptance.store.getState().session.draft.content.source);
  const check = async (name, run) => { await run(); checks.push(name); await screenshot(name); };
  const button = name => page.getByRole('button', { name, exact: true });
  const select = (name, value) => page.getByRole('combobox', { name, exact: true }).selectOption(value);
  const chart = page.getByRole('group', { name: '散点图：横轴 / 纵轴' });
  const svg = chart.locator('svg').first();
  let bound;
  await check('01-preview', async () => {
    await button('图示').click();
    await button('从文中表格制图…').click();
    await page.getByRole('button', { name: /横轴 \/ 纵轴/ }).click();
    await select('图表类型', 'scatter');
    await select('点大小列', '2');
    await select('分组列', '3');
    await button('预览图表').click();
    await svg.waitFor();
    assert.equal(await read(), fixture);
  });
  await check('02-insert', async () => {
    await button('插入联动散点图').press('Enter');
    bound = await read();
    const block = /\r\n\r\n```table-scatter\r\n[^\r\n]+\r\n```\r\n/u;
    assert.match(bound, block);
    assert.equal(bound.replace(block, ''), fixture);
    await button('关闭表格编辑').click();
    await selectMarkdownDisplay(page, '分栏');
    await svg.waitFor();
  });
  const shapeCount = () => svg.locator('path, circle, ellipse').count();
  await check('03-legend', async () => {
    const original = await shapeCount();
    const legend = chart.getByText('甲', { exact: true });
    await legend.click();
    assert.ok(await shapeCount() < original);
    await legend.click();
    assert.equal(await shapeCount(), original);
  });
  await check('03-hover', async () => {
    await chart.scrollIntoViewIfNeeded();
    const bounds = await chart.boundingBox();
    assert.ok(bounds);
    // The middle point is centered around (20, 10) in the fixed 500×300 plot.
    await page.mouse.move(bounds.x + 326, bounds.y + 157);
    await svg.getByText(/第 2 行/u).waitFor({ timeout: 3000 });
  });
  await check('03-svg-download', async () => {
    await chart.scrollIntoViewIfNeeded();
    const bounds = await chart.boundingBox();
    assert.ok(bounds);
    const download = page.waitForEvent('download', { timeout: 5000 });
    const [file] = await Promise.all([download, page.mouse.click(bounds.x + bounds.width - 33, bounds.y + bounds.height - 33)]);
    assert.match(file.suggestedFilename(), /\.svg$/u);
    const destination = path.join(out, 'scatter-download.svg');
    await file.saveAs(destination);
    assert.match(fs.readFileSync(destination, 'utf8'), /<svg[\s>]/u);
  });
  const replace = (from, to) => page.evaluate(({ from, to }) => {
    const view = window.editorAcceptance.view();
    const start = view.state.doc.toString().indexOf(from);
    if (start < 0) throw new Error('Test fixture not present');
    view.dispatch({ changes: { from: start, to: start + from.length, insert: to } });
  }, { from, to });
  const data = page.locator('.markdown-scatter details pre');
  await check('04-live-edit', async () => {
    await replace('| 10 | 20 |', '| 19 | 20 |');
    await page.waitForFunction(() => document.querySelector('.markdown-scatter details pre')?.textContent.includes('19 · 20'));
    assert.match(await data.textContent(), /19 · 20 · 大小 5 · 甲/u);
    await svg.waitFor();
  });
  await check('05-invalid-and-undo', async () => {
    await replace('| 19 | 20 |', '| 无效 | 20 |');
    await page.getByText(/联动图表暂不可用.*无效的散点数值/u).waitFor();
    assert.equal(await svg.count(), 0);
    await button('撤销编辑').click();
    await svg.waitFor();
  });
  await check('06-html-export', async () => {
    const exported = await page.evaluate(source => window.scatterHtml(source), bound);
    const html = await page.evaluate(value => {
      const doc = new DOMParser().parseFromString(value, 'text/html');
      const image = doc.querySelector('img[alt^="散点图"]');
      return { src: image?.getAttribute('src'), pending: doc.querySelector('pre[data-scatter-chart]') !== null };
    }, exported);
    assert.match(html.src, /^data:image\/svg\+xml/u);
    assert.equal(html.pending, false);
    fs.writeFileSync(path.join(out, 'scatter.html'), exported);
  });
  await check('06-reading', async () => {
    await selectMarkdownDisplay(page, '阅读预览');
    await svg.waitFor();
    await page.setViewportSize({ width: 650, height: 900 });
    const bounds = await chart.boundingBox();
    assert.ok(bounds && bounds.width <= 502);
  });
}
