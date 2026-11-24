import { openPageEditorOptions } from './page-appearance-controls.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { glassDesktopContext } from './glass-desktop-context.mjs';
import { captureGlyphs, compareGlyphs, previewForeground } from './glass-glyphs.mjs';
import { glassPixels } from './glass-pixels.mjs';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';

const manifest = path.resolve(process.argv[2]);
const { m, page, browser } = await glassDesktopContext(manifest);
const checks = [], errors = [];
const check = (name, condition) => { assert.ok(condition, name); checks.push(name); };
const button = name => page.getByRole('button', { name, exact: true });
const shot = name => page.screenshot({ path: path.join(m.out, `${name}.png`) });
const focus = target => target.evaluate(node => node === document.activeElement);
const rail = page.getByRole('navigation', { name: '文档左侧快速导航' });
const marks = rail.locator('[data-quick-id]');
const content = page.locator('.cm-content');
const source = () => content.evaluate(node => node.cmTile.root.view.state.doc.toString());
const replace = text => content.evaluate((node, insert) => {
  const view = node.cmTile.root.view;
  view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert }, selection: { anchor: 0 } });
}, text);
page.on('pageerror', error => errors.push(error.message));
page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });

async function directoryCloses(key, opener = button('展开文档目录')) {
  await button('展开文档目录').press('Enter');
  check(`${key}: directory opens with focus on its close control`, await focus(button('收起文档目录')));
  await page.keyboard.press(key);
  await page.waitForFunction(() => !document.querySelector('.quick-navigation[data-outline="true"]'));
  check(`${key}: directory returns to the visible opener`, await focus(opener));
}

async function verifyGlass() {
  const open = async () => {
    await button('文字颜色').click();
    await page.getByRole('tab', { name: '背景', exact: true }).click();
  };
  const setGlass = async value => {
    await open();
    await page.getByRole('combobox', { name: '阅读增强', exact: true }).selectOption(value);
    await page.keyboard.press('Escape');
  };
  const fixture = path.join(m.out, 'synthetic-glass.png');
  const bytes = await page.evaluate(() => {
    const canvas = document.createElement('canvas'); canvas.width = 1200; canvas.height = 800;
    const context = canvas.getContext('2d');
    context.fillStyle = '#fff'; context.fillRect(0, 0, 1200, 800);
    context.fillStyle = '#000'; context.fillRect(600, 0, 600, 800);
    return canvas.toDataURL().split(',')[1];
  });
  fs.writeFileSync(fixture, Buffer.from(bytes, 'base64'));
  await setGlass('off');
  await open(); await button('图片').click();
  const pick = promisify(execFile)('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', 'scripts/appearance-native-picker.ps1', '-Manifest', manifest, '-Image', fixture], { windowsHide: true });
  void pick.catch(() => {});
  await page.getByRole('button', { name: /^(选择|更换)本地图片$/ }).click(); await pick;
  await page.locator('.appearance-image-name').filter({ hasText: 'synthetic-glass.png' }).waitFor();
  await page.keyboard.press('Escape');
  await selectMarkdownDisplay(page, '阅读预览');
  await page.locator('.markdown-preview-body > h1').waitFor();
  await page.locator('.markdown-preview-pane').evaluate(node => { node.scrollTop = 0; node.blur(); });
  const off = await captureGlyphs(page, m.out, 'native-glass-off');
  await setGlass('glass');
  await page.waitForFunction(() => document.querySelector('.markdown-adaptive-glass')?.dataset.status === 'adaptive');
  const on = await captureGlyphs(page, m.out, 'native-glass-on');
  const backing = await glassPixels(page, on.backing, off.backing, await previewForeground(page));
  check('Windows picker supplied the split backdrop and glass visibly changes its pixels', backing.regions.some(region => region.changed > 10000));
  check('WebView2 title and paragraph remain sharp above that changed backing',
    await compareGlyphs(page, off, on, m.out, 'native-glass', { requireExactHeading: true }));
  await shot('desktop-reading-glass');
}

try {
  await page.setViewportSize({ width: 1440, height: 900 });
  const prefs = page.getByRole('dialog', { name: 'AI 与外部连接' });
  if (await prefs.isVisible()) await page.keyboard.press('Escape');
  if (!await content.count()) await button('新建笔记').first().click();
  await selectMarkdownDisplay(page, '源码');
  const long = '# Desktop Sharp 快速导航\n\n' + Array.from({ length: 159 }, (_, i) => `第 ${i + 1} 段。隔离文档不访问真实库。`).join('\n\n');
  await replace(long);
  await page.waitForFunction(() => document.querySelectorAll('[data-quick-id]:enabled').length === 160);
  check('160 marks provide one Tab stop in production WebView2', await marks.evaluateAll(nodes => nodes.filter(node => node.tabIndex === 0).length === 1));
  await button('查看书签').focus(); await page.keyboard.press('Tab');
  check('Tab enters the group', await focus(marks.first()));
  await page.keyboard.press('ArrowDown');
  check('ArrowDown moves to the next mark', await focus(marks.nth(1)));
  await page.keyboard.press('End');
  check('End scrolls the final mark into view', await marks.last().evaluate(node => node === document.activeElement && node.matches(':focus-visible') && node.getBoundingClientRect().bottom <= node.parentElement.getBoundingClientRect().bottom + 1));
  await page.keyboard.press('Tab');
  check('Tab leaves the marks without changing the original source', !await marks.last().evaluate(node => node.parentElement.contains(document.activeElement)) && await source() === long);
  await directoryCloses('Escape');
  await directoryCloses('Enter');
  await shot('desktop-wide-outline-return');
  await page.setViewportSize({ width: 760, height: 560 });
  await button('展开快速导航').press('Enter');
  const collapsed = button('收起快速导航');
  check('expanded drawer has matching action name, title and state', await collapsed.getAttribute('title') === '收起快速导航' && await collapsed.getAttribute('aria-expanded') === 'true');
  await directoryCloses('Escape');
  await shot('desktop-narrow-outline-return');
  await collapsed.press('Enter');
  await openPageEditorOptions(page);
  const navigationSetting = page.getByRole('checkbox', { name: '左侧快速导航' });
  await navigationSetting.uncheck();
  await directoryCloses('Escape', button('页面与阅读'));
  check('Appearance flow does not leave a rail behind', !await rail.count());
  await button('页面与阅读').click(); await navigationSetting.check(); await button('页面与阅读').click();
  await page.setViewportSize({ width: 1440, height: 900 });
  const table = '# Desktop Sharp 图表\n\n文中数据与图表预览。WebView2 清晰验证。\n\n| 模块 | 缺陷数 |\n| --- | ---: |\n| 编辑器 | 7 |\n| 导图 | 3 |\n';
  await replace(table);
  await button('图示').press('Enter');
  const example = page.getByRole('group', { name: '插入示例图表模板', exact: true });
  const fromTable = button('从文中表格制图…');
  check('sample templates and real table chart are separate visible actions', await example.getByRole('button', { name: '柱状图模板' }).isVisible() && await fromTable.isVisible() && !await example.getByRole('button', { name: '从文中表格制图…', exact: true }).count());
  await shot('desktop-chart-entries');
  await fromTable.click();
  await page.getByRole('button', { name: /模块 \/ 缺陷数/ }).click();
  await button('预览图表').click();
  const chartPreview = page.getByAltText('表格数据图表预览，原始数据见下方明细');
  await chartPreview.scrollIntoViewIfNeeded();
  check('chart preview leaves the live document untouched', await source() === table);
  await shot('desktop-table-chart-preview');
  await button('插入独立图表').click();
  check('explicit insert uses selected table data', /```mermaid[\s\S]*编辑器/.test(await source()));
  await button('关闭表格编辑').click();
  await button('撤销编辑').click();
  check('one undo restores the exact original table', await source() === table);
  await verifyGlass();
  check('no WebView2 console or page errors', errors.length === 0);
  console.log(`${checks.length} isolated WebView2 checks passed: ${m.out}`);
} catch (error) {
  await shot('desktop-failure').catch(() => {});
  throw error;
} finally {
  fs.writeFileSync(path.join(m.out, 'ui-audit-results.json'), JSON.stringify({ checks, errors }, null, 2));
  await browser.close();
}
