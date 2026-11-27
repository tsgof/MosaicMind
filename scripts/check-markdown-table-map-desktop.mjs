import fs from 'node:fs';
import path from 'node:path';
import { openPageEditorOptions } from './page-appearance-controls.mjs';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';
import { waitForSavedMarkdown } from './wait-for-saved-markdown.mjs';

export async function checkNativeTableMap(page, { restart, check, shot, out }) {
  const button = name => page.getByRole('button', { name, exact: true });
  const map = page.getByRole('group', { name: '地图', exact: true }).locator('svg');
  const evidence = path.join(out, 'map-source.json');
  if (!await page.locator('.cm-editor').count()) {
    if (await page.locator('.note-list-item').count()) await page.locator('.note-list-item').first().click();
    else await page.locator('[aria-label="新建笔记"]').click();
  }
  if (restart) {
    await selectMarkdownDisplay(page, '阅读预览');
    await waitForSavedMarkdown(page, JSON.parse(fs.readFileSync(evidence, 'utf8')).linked);
    await map.getByText('区乙', { exact: true }).waitFor();
    check('reopen renders the stored map, including the region without a value', await map.isVisible());
    await shot('map-restart');
    return;
  }
  await selectMarkdownDisplay(page, '源码');
  await openPageEditorOptions(page);
  await page.getByRole('combobox', { name: '正文输入方式' }).selectOption('standard');
  await button('页面与阅读').click();
  const body = page.locator('.cm-content[contenteditable="true"]');
  const read = () => page.locator('.cm-content').evaluate(el => el.cmTile.root.view.state.doc.toString());
  const fixture = '| 区域 | 数值 |\n| --- | --- |\n| 区甲 | 12 |\n\n末尾\n\n';
  await body.click(); await body.press('Control+a'); await page.keyboard.insertText(fixture);
  await waitForSavedMarkdown(page, fixture);
  await selectMarkdownDisplay(page, '分栏');
  const open = async () => {
    await button('图示').click(); await button('从文中表格制图…').click();
    await page.getByRole('button', { name: /区域 \/ 数值/ }).click();
    await page.getByRole('combobox', { name: '图表类型' }).selectOption('map');
  };
  await open();
  await page.getByRole('textbox', { name: '地图 URL' }).fill('https://example.com/synthetic.geojson');
  await button('核对下载来源').click();
  await page.getByText('https://example.com', { exact: true }).waitFor();
  check('URL is reviewed before download, without modifying source', await read() === fixture);
  await button('不下载').click();
  const geo = { type: 'FeatureCollection', features: [0, 3].map((x, i) => ({ type: 'Feature', properties: { name: ['区甲', '区乙'][i] },
    geometry: { type: 'Polygon', coordinates: [[[x, 0], [x, 2], [x + 2, 2], [x + 2, 0], [x, 0]]] },
  })) };
  const fixtureBytes = Buffer.from(JSON.stringify(geo));
  const useHttps = process.env.MOSAICMIND_TEST_MAP_HTTPS === '1';
  if (useHttps) {
    // Optional public transport check uses only this generated synthetic fixture.
    const encoded = fixtureBytes.toString('base64url');
    const payload = encoded.padEnd(Math.ceil(encoded.length / 4) * 4, '=');
    await page.getByRole('textbox', { name: '地图 URL' }).fill(`https://httpbin.org/base64/${payload}`);
    await button('核对下载来源').click();
    await button('确认下载地图').click();
    const outcome = await Promise.race([button('确认准备资源').waitFor().then(() => null),
      page.locator('.table-chart-workflow [role=alert]').waitFor().then(() => page.locator('.table-chart-workflow [role=alert]').textContent())]);
    check('confirmed HTTPS returned valid GeoJSON: ' + (outcome ?? 'OK'), outcome === null);
  } else {
    const chooser = page.waitForEvent('filechooser');
    await button('选择本地 GeoJSON').click();
    await (await chooser).setFiles({ name: 'synthetic.geojson', mimeType: 'application/geo+json', buffer: fixtureBytes });
  }
  await button('确认准备资源').click();
  await button('插入就绪项到当前光标').click();
  if (await button('关闭资源结果').isVisible()) await button('关闭资源结果').click();
  const attached = await read();
  const resource = /\[(?:synthetic|httpbin\.org)\.geojson\]\(mosaicmind-resource:([a-f0-9-]+)\)/u.exec(attached)?.[1];
  check('stores a managed attachment in the same document', !!resource);
  check('another document cannot read this resource', await page.evaluate(async id => {
    try { await window.__TAURI_INTERNALS__.invoke('read_document_geojson', { noteId: '00000000-0000-4000-8000-000000000000', id }); return false; }
    catch (error) { return String(error).includes('授权'); }
  }, resource));
  await waitForSavedMarkdown(page, attached);
  await open();
  await button('预览图表').click();
  await map.getByText('区甲', { exact: true }).waitFor();
  check('real verified resource renders without writing the chart', await read() === attached);
  await shot('map-preview');
  await button('插入联动地图').click();
  await button('关闭表格编辑').click();
  const linked = await read();
  check('map stores only a binding, without copied geometry or URL', linked.replace(/\n\n```table-map\n[^\n]+\n```\n/u, '') === attached && !linked.includes('https:'));
  await waitForSavedMarkdown(page, linked);
  fs.writeFileSync(evidence, JSON.stringify({ linked }));
  await selectMarkdownDisplay(page, '阅读预览');
  await map.getByText('区甲', { exact: true }).waitFor();
  check('map renders in the normal reading pane', await map.isVisible());
  await map.scrollIntoViewIfNeeded();
  const label = map.getByText('区甲', { exact: true });
  await label.hover();
  await map.getByText('区甲：12', { exact: true }).waitFor();
  await shot('map-hover');
  const bounds = await map.boundingBox();
  const [file] = await Promise.all([page.waitForEvent('download', { timeout: 7000 }),
    page.mouse.click(bounds.x + bounds.width - 25, bounds.y + bounds.height - 25)]);
  const target = path.join(out, 'map-download.svg');
  await file.saveAs(target);
  const downloaded = fs.readFileSync(target, 'utf8');
  check('downloads the rendered local SVG', file.suggestedFilename().endsWith('.svg') && downloaded.includes('区甲') && downloaded.includes('区乙'));
  await shot('map-reading');
}
