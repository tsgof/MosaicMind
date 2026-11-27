import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { runCherryUpstream } from './cherry-upstream-browser.mjs';

const echartsPath = process.argv[3];
assert.ok(echartsPath, 'Pass the locked ECharts 6.0.0 dist/echarts.min.js as the second argument.');
const echarts = fs.readFileSync(echartsPath);
assert.equal(createHash('sha256').update(echarts).digest('hex'), 'baa8dfe7e1d9336b98e8986ba7e20ea15e7cdbea1ef42a59d59478632fa45a1d');
const table = (header, ...rows) => [header, header.split('|').slice(1, -1).map(() => '---').join(' | '), ...rows].join('\n');
const fixture = [
  table('| :scatter:{"title":"样本散点","cherry:mapping":{"x":"横轴","y":"纵轴","size":"大小","series":"分组"}} | 横轴 | 纵轴 | 大小 | 分组 |', '| A1 | 10 | 20 | 5 | 甲 |', '| B1 | 20 | 10 | 8 | 乙 |', '| A2 | 28 | 25 | 9 | 甲 |'),
  table('| :radar:{"title":"能力雷达"} | 速度 | 稳定 | 精度 |', '| A | 10 | 20 | 30 |', '| B | 20 | 15 | 18 |'),
  table('| :heatmap:{"title":"时段热力"} | 周一 | 周二 | 周三 |', '| 上午 | 10 | 20 | 30 |', '| 下午 | 11 | 22 | 33 |'),
  table('| :map:{"title":"合成地图","mapDataSource":"/synthetic-map.json"} | 数值 |', '| 区甲 | 12 |', '| 区乙 | 30 |'),
].join('\n\n');
const map = { type: 'FeatureCollection', features: [0, 3].map((x, i) => ({
  type: 'Feature', properties: { name: ['区甲', '区乙'][i] },
  geometry: { type: 'Polygon', coordinates: [[[x, 0], [x, 2], [x + 2, 2], [x + 2, 0], [x, 0]]] },
})) };

async function checkRadar({ page, screenshot, out }) {
  const radar = page.locator('[data-chart-type="radar"]');
  const svg = radar.locator('svg').first();
  const legend = svg.getByText('B', { exact: true });
  await radar.scrollIntoViewIfNeeded();
  const shapeCount = () => svg.locator('path').count();
  const original = await shapeCount();
  const waitForShapes = hidden => page.waitForFunction(({ original, hidden }) => {
    const count = document.querySelector('[data-chart-type="radar"] svg')?.querySelectorAll('path').length;
    return typeof count === 'number' && (hidden ? count < original : count === original);
  }, { original, hidden });
  await legend.click();
  await waitForShapes(true);
  await screenshot('radar-legend-hidden');
  await legend.click();
  await waitForShapes(false);

  // Use the original coordinate system only to aim a real pointer at A's precision vertex.
  const point = await radar.evaluate(el => {
    const chart = window.echarts.getInstanceByDom(el);
    const [x, y] = chart.getModel().getSeriesByIndex(0).coordinateSystem.dataToPoint(30, 2);
    const rect = el.getBoundingClientRect();
    return [rect.left + x, rect.top + y];
  });
  await page.mouse.move(...point);
  const tooltip = radar.locator('div').filter({ hasText: /^A速度10稳定20精度30$/u });
  await tooltip.first().waitFor();
  await screenshot('radar-hover');

  await checkSvgDownload(page, radar, out, 'radar', ['能力雷达', '速度', '稳定', '精度']);
  await screenshot('radar-after-download');
}

async function checkSvgDownload(page, chart, out, kind, labels) {
  const bounds = await chart.boundingBox();
  assert.ok(bounds);
  // Bottom-right toolbox in the fixed Cherry chart box, shared by all four chart types.
  const [file] = await Promise.all([
    page.waitForEvent('download'), page.mouse.click(bounds.x + bounds.width - 25, bounds.y + bounds.height - 25),
  ]);
  assert.match(file.suggestedFilename(), /\.svg$/u);
  const destination = path.join(out, `${kind}-download.svg`);
  await file.saveAs(destination);
  const image = fs.readFileSync(destination, 'utf8');
  assert.match(image, /<svg[\s>]/u);
  for (const text of labels) assert.ok(image.includes(text), text);
}

async function drag(page, x, y, dx, dy) {
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps: 8 });
  await page.mouse.up();
}

async function checkMap({ page, screenshot, out }) {
  const chart = page.locator('[data-chart-type="map"]');
  const label = chart.locator('svg').first().getByText('区甲', { exact: true });
  await chart.scrollIntoViewIfNeeded();
  await label.hover();
  await chart.locator('div').filter({ hasText: /^区甲: 12$/u }).first().waitFor();
  await screenshot('map-hover');
  const mapSeries = () => chart.evaluate(el => {
    const { center, zoom } = window.echarts.getInstanceByDom(el).getOption().series[0];
    return { center, zoom };
  });
  const before = await mapSeries();
  await page.mouse.wheel(0, -120);
  await page.waitForFunction(el => window.echarts.getInstanceByDom(el).getOption().series[0].zoom > 1, await chart.elementHandle());
  assert.ok((await mapSeries()).zoom > before.zoom);
  await screenshot('map-zoom');
  const point = await label.boundingBox();
  assert.ok(point);
  const center = (await mapSeries()).center;
  await drag(page, point.x + point.width / 2, point.y + point.height / 2, 36, 16);
  assert.notDeepEqual((await mapSeries()).center, center);
  await screenshot('map-pan');
  await checkSvgDownload(page, chart, out, 'map', ['合成地图', '区甲', '区乙']);
}

const { out } = await runCherryUpstream({ feature: 'advanced-table-charts', fixture: '', async exercise({ page, address, observations, screenshot, out }) {
  const origin = new URL(address).origin;
  await page.setViewportSize({ width: 1200, height: 1000 });
  const requested = [];
  page.on('request', request => { if (request.resourceType() === 'fetch') requested.push(request.url()); });
  await page.route(`${origin}/audit-echarts.js`, route => route.fulfill({ body: echarts, contentType: 'text/javascript' }));
  await page.route(`${origin}/synthetic-map.json`, async route => {
    // Let Cherry mount the loading chart before its fetch callback refreshes the existing node.
    await new Promise(resolve => setTimeout(resolve, 450));
    await route.fulfill({ json: map });
  });
  await page.route(address, route => route.fulfill({ contentType: 'text/html', body: `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><link rel="icon" href="data:,"><link rel="stylesheet" href="/package/dist/cherry-markdown.min.css"><style>html,body,#cherry{height:100%;margin:0}</style><div id="cherry"></div><script src="/package/dist/cherry-markdown.js"></script><script src="/audit-echarts.js"></script><script src="/package/dist/addons/advance/cherry-table-echarts-plugin.js"></script></html>` }));
  await page.goto(address);
  await page.evaluate(value => {
    const options = { id: 'cherry', value, locale: 'zh_CN', editor: { defaultModel: 'edit&preview' },
      themeSettings: { mainTheme: 'light' }, externals: { echarts: window.echarts },
      engine: { syntax: { table: { enableChart: true, chartRenderEngine: window.CherryTableEchartsPlugin, externals: ['echarts'] } } } };
    window.cherry = new window.Cherry(options);
  }, fixture);
  for (const [kind, count] of [['scatter', 3], ['radar', 2], ['heatmap', 6], ['map', 2]]) {
    const chart = page.locator(`.cherry-echarts-wrapper[data-chart-type="${kind}"]`);
    await chart.locator('svg').first().waitFor();
    if (kind === 'map') await page.waitForFunction(el => window.echarts.getInstanceByDom(el)?.getOption().series[0]?.data?.length === 2, await chart.elementHandle());
    const option = await chart.evaluate(el => window.echarts.getInstanceByDom(el).getOption());
    assert.equal(option.series.reduce((total, series) => total + series.data.length, 0), count, kind);
    assert.ok(option.toolbox[0].feature.saveAsImage.show, kind);
    assert.equal(option.toolbox[0].feature.saveAsImage.type, 'svg');
    await chart.scrollIntoViewIfNeeded();
    await screenshot(kind);
    observations.push({ kind, pointCount: count, series: option.series.map(series => series.name),
      saveAsImage: 'svg', tooltip: option.tooltip[0].trigger, legends: option.legend?.length ?? 0,
      zooms: option.dataZoom?.length ?? 0, visualMaps: option.visualMap?.length ?? 0 });
  }
  await checkRadar({ page, screenshot, out });
  observations.push({ radarLegendToggle: true, radarHover: { name: 'A', values: [10, 20, 30] }, radarSvgDownloaded: true });
  const scatter = page.locator('[data-chart-type="scatter"]');
  await scatter.getByText('甲', { exact: true }).click();
  assert.equal(await scatter.evaluate(el => window.echarts.getInstanceByDom(el).getOption().legend[0].selected['甲']), false);
  await scatter.getByText('甲', { exact: true }).click();
  assert.equal(await scatter.evaluate(el => window.echarts.getInstanceByDom(el).getOption().legend[0].selected['甲']), true);
  const heatmap = page.locator('[data-chart-type="heatmap"]');
  await heatmap.scrollIntoViewIfNeeded();
  const pixel = await heatmap.evaluate(el => {
    const [x, y] = window.echarts.getInstanceByDom(el).convertToPixel({ seriesIndex: 0 }, [1, 1]);
    const { left, top } = el.getBoundingClientRect();
    return [left + x, top + y];
  });
  await page.mouse.move(...pixel);
  await heatmap.locator('strong').filter({ hasText: '22' }).waitFor();
  await screenshot('heatmap-hover');
  await page.mouse.click(...pixel);
  assert.ok(await heatmap.evaluate(el => window.echarts.getInstanceByDom(el).getModel().getSeriesByIndex(0).isSelected(4)));
  await page.mouse.move(pixel[0], pixel[1] + 75);
  await screenshot('heatmap-selected');
  const heatBounds = await heatmap.boundingBox();
  assert.ok(heatBounds);
  // Left handle of the horizontal color range, in the fixed upstream 500×300 box.
  await drag(page, heatBounds.x + heatBounds.width / 2 - 72, heatBounds.y + 228, 45, 0);
  const [low, high] = await heatmap.evaluate(el => window.echarts.getInstanceByDom(el).getOption().visualMap[0].range);
  assert.ok(low > 10, `Expected the lower color bound to increase, got ${low}`);
  assert.equal(high, 33);
  await screenshot('heatmap-range');
  await checkSvgDownload(page, heatmap, out, 'heatmap', ['时段热力', '周二', '下午']);
  observations.push({ scatterLegendToggle: true, heatmapHoverValue: 22, heatmapCellSelected: true, heatmapRange: [low, high], heatmapSvgDownloaded: true });
  await checkMap({ page, screenshot, out });
  observations.push({ mapHover: { name: '区甲', value: 12 }, mapZoom: true, mapPan: true, mapSvgDownloaded: true });
  const readFirstPoint = () => page.locator('[data-chart-type="scatter"]').evaluate(el => window.echarts.getInstanceByDom(el).getOption().series[0].data[0].value[0]);
  assert.equal(await readFirstPoint(), 10);
  // Original editor API changes the table source; no mutation of the chart's options by the test.
  await page.evaluate(value => window.cherry.setValue(value), fixture.replace('| A1 | 10 |', '| A1 | 19 |'));
  await page.waitForFunction(() => window.echarts.getInstanceByDom(document.querySelector('[data-chart-type="scatter"]'))?.getOption().series[0].data[0].value[0] === 19);
  await page.evaluate(value => window.cherry.setValue(value), fixture.replace('| A | 10 | 20 | 30 |', '| A | 25 | 无效值 | 30 |'));
  await page.waitForFunction(() => {
    const radar = document.querySelector('[data-chart-type="radar"]');
    const item = radar && window.echarts.getInstanceByDom(radar)?.getOption().series[0].data[0];
    return item?.name === 'A' && item.value[0] === 25 && item.value[1] === 0;
  });
  await page.locator('[data-chart-type="radar"]').scrollIntoViewIfNeeded();
  await screenshot('radar-source-edit');
  observations.push({ radarSourceEdit: [25, 0, 30], radarInvalidNumberCoercedToZero: true });
  await page.evaluate(value => window.cherry.setValue(value), fixture.replace('| 下午 | 11 | 22 | 33 |', '| 下午 | 11 | 29 | 33 |').replace('| 区甲 | 12 |', '| 区甲 | 21 |'));
  await page.waitForFunction(() => {
    const option = kind => {
      const element = document.querySelector(`[data-chart-type="${kind}"]`);
      return element && window.echarts.getInstanceByDom(element)?.getOption();
    };
    return option('heatmap')?.series[0].data[4][2] === 29 && option('map')?.series[0].data[0].value === 21;
  });
  observations.push({ heatmapSourceEdit: 29, mapSourceEdit: 21 });
  assert.deepEqual([...new Set(requested)], [`${origin}/synthetic-map.json`]);
  observations.push({ sourceEditRerenders: true, explicitSameOriginMapOnly: true, viewport: '1200×1000' });
} });
fs.writeFileSync(path.join(out, 'fixture.md'), fixture);
console.log(`Verified 4 chart types and source-driven redraw: ${out}`);
