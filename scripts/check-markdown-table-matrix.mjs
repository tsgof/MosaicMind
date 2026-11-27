import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { build, preview } from 'vite';
import { withCherryTestBrowser } from './cherry-test-browser.mjs';
import { cherryWorkbenchEntry } from './cherry-workbench-fixture.mjs';
import { cherryWorkbenchHtml } from './cherry-workbench-source.mjs';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';

const table = '| 对象 | 速度 | 稳定 | 精度 |\r\n| --- | --- | --- | --- |\r\n| A | 10 | 20 | 30 |\r\n| B | 20 | 15 | 18 |';
const fixture = table + '\r\n\r\n保留正文';
const out = path.resolve(`docs/audit/markdown-table-matrix-${Date.now()}`);
fs.mkdirSync(out, { recursive: true });
const index = path.join(out, 'index.html');
fs.writeFileSync(index, cherryWorkbenchHtml);
fs.writeFileSync(path.join(out, 'editor.tsx'), cherryWorkbenchEntry(fixture, { writing: true }) + `
import { convertMarkdownExport } from '/src/services/markdownFormatExport';
window.matrixHtml = async source => new TextDecoder().decode((await convertMarkdownExport(source, '', 'html')).data);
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
console.log(`${checks.length} matrix checks; evidence: ${out}`);

async function exercise({ page, address, screenshot }) {
  await page.setViewportSize({ width: 1200, height: 900 });
  await page.goto(address);
  await page.waitForFunction(() => !!window.editorAcceptance?.view());
  const read = () => page.evaluate(() => window.editorAcceptance.store.getState().session.draft.content.source);
  const check = async (name, run) => { await run(); checks.push(name); await screenshot(name); };
  const button = name => page.getByRole('button', { name, exact: true });
  const chart = label => page.getByRole('group', { name: label, exact: true });
  const download = async (svg, name) => {
    await svg.scrollIntoViewIfNeeded();
    const bounds = await svg.boundingBox();
    assert.ok(bounds);
    const [file] = await Promise.all([page.waitForEvent('download', { timeout: 5000 }),
      page.mouse.click(bounds.x + bounds.width - 25, bounds.y + bounds.height - 25)]);
    const destination = path.join(out, name + '.svg');
    await file.saveAs(destination);
    assert.match(file.suggestedFilename(), /\.svg$/u);
    assert.match(fs.readFileSync(destination, 'utf8'), /<svg[\s>]/u);
  };
  const open = async kind => {
    await button('图示').click();
    await button('从文中表格制图…').click();
    await page.getByRole('button', { name: /对象 \/ 速度/ }).click();
    await page.getByRole('combobox', { name: '图表类型', exact: true }).selectOption(kind);
    await button('预览图表').click();
  };
  await check('01-radar-preview', async () => {
    await open('radar');
    const svg = chart('雷达图').locator('svg');
    await svg.waitFor();
    const paths = () => svg.locator('path').count();
    const original = await paths();
    await svg.getByText('B', { exact: true }).click();
    await page.waitForFunction(({ original }) => document.querySelector('[aria-label="雷达图"] svg')?.querySelectorAll('path').length < original, { original });
    await download(svg, 'radar');
    assert.equal(await read(), fixture);
  });
  let radar;
  await check('02-radar-insert', async () => {
    await button('插入联动雷达图').press('Enter');
    radar = await read();
    assert.match(radar, /```table-radar/u);
    assert.equal(radar.replace(/\r\n\r\n```table-radar\r\n[^\r\n]+\r\n```\r\n/u, ''), fixture);
    await button('关闭表格编辑').click();
  });
  await check('03-heatmap-preview-and-insert', async () => {
    await open('heatmap');
    const svg = chart('热力图').locator('svg');
    await svg.getByText('30', { exact: true }).first().waitFor();
    await svg.scrollIntoViewIfNeeded();
    const plotted = await svg.getByText('18', { exact: true }).boundingBox();
    assert.ok(plotted);
    await page.mouse.move(plotted.x + plotted.width / 2, plotted.y + plotted.height / 2);
    await svg.getByText('精度：18', { exact: true }).waitFor();
    await page.mouse.click(plotted.x + plotted.width / 2, plotted.y + plotted.height / 2);
    await page.mouse.move(plotted.x, plotted.y + 100);
    await svg.locator('[stroke="#ff6b6b"]').first().waitFor();
    await screenshot('03-heatmap-selected');
    const bounds = await svg.boundingBox();
    assert.ok(bounds);
    const leftHandle = bounds.x + bounds.width / 2 - 70, handleY = bounds.y + 225;
    await page.mouse.move(leftHandle, handleY); await page.mouse.down();
    await page.mouse.move(leftHandle + 45, handleY, { steps: 8 }); await page.mouse.up();
    await svg.getByText('16', { exact: true }).first().waitFor();
    await screenshot('03-heatmap-range');
    await download(svg, 'heatmap');
    assert.equal(await read(), radar);
    await button('插入联动热力图').press('Enter');
    assert.match(await read(), /```table-heatmap/u);
    await button('关闭表格编辑').click();
    await selectMarkdownDisplay(page, '分栏');
    await chart('雷达图').locator('svg').waitFor();
    await chart('热力图').locator('svg').waitFor();
  });
  await check('04-linked-update-and-export', async () => {
    const update = await page.evaluate(() => {
      const view = window.editorAcceptance.view();
      const start = view.state.doc.toString().indexOf('| 10 |') + 2;
      view.dispatch({ changes: { from: start, to: start + 2, insert: '19' } });
      return window.editorAcceptance.store.getState().session.draft.content.source;
    });
    assert.match(update, /\| 19 \|/u);
    await chart('热力图').locator('svg').getByText('19', { exact: true }).first().waitFor();
    const html = await page.evaluate(source => window.matrixHtml(source), update);
    assert.match(html, /data:image\/svg\+xml/u);
    assert.match(html, /alt="雷达图"/u);
    assert.match(html, /alt="热力图"/u);
  });
  await check('05-invalid-source-and-undo', async () => {
    await page.evaluate(() => {
      const view = window.editorAcceptance.view();
      const start = view.state.doc.toString().indexOf('| 19 |') + 2;
      view.dispatch({ changes: { from: start, to: start + 2, insert: '无效' } });
    });
    await page.getByText(/联动图表暂不可用.*速度/u).first().waitFor();
    assert.equal(await chart('雷达图').locator('svg').count(), 0);
    assert.equal(await chart('热力图').locator('svg').count(), 0);
    await button('撤销编辑').click();
    await chart('雷达图').locator('svg').waitFor();
    await chart('热力图').locator('svg').waitFor();
  });
  await check('06-narrow-reading', async () => {
    await selectMarkdownDisplay(page, '阅读预览');
    await page.setViewportSize({ width: 440, height: 720 });
    await chart('雷达图').locator('svg').waitFor();
    await chart('热力图').locator('svg').waitFor();
    assert.ok((await chart('热力图').boundingBox()).width < 440);
  });
  await check('07-light-and-forced-colors-data', async () => {
    const heat = chart('热力图').locator('svg');
    const fill = await heat.getByText('热力图', { exact: true }).getAttribute('fill');
    await page.evaluate(() => { document.documentElement.dataset.theme = 'light'; });
    await page.waitForFunction(previous => [...document.querySelectorAll('[aria-label="热力图"] svg text')].some(
      label => label.textContent === '热力图' && label.getAttribute('fill') !== previous), fill);
    await screenshot('07-light');
    await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' });
    const summary = page.locator('summary').filter({ hasText: '查看热力图数据' });
    await summary.press('Enter');
    const details = page.locator('details[open]').filter({ has: summary });
    const restored = /\| A \| (10|19) \| 20 \| 30 \|/u.exec(await read())?.[1];
    assert.ok(restored);
    assert.ok((await details.locator('pre').textContent()).includes(`A：${restored} · 20 · 30`));
    await details.locator('pre').scrollIntoViewIfNeeded();
    await screenshot('07-forced-colors-data');
  });
}
