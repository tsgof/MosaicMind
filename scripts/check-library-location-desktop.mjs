import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { glassDesktopContext } from './glass-desktop-context.mjs';
import { checkLibraryDrawer } from './library-drawer-cases.mjs';

const { m, page, browser } = await glassDesktopContext(process.argv[2]);
const checks = [], errors = [];
const check = (name, value) => { assert.ok(value, name); checks.push(name); };
const button = (name, container = page) => container.getByRole('button', { name, exact: true });
const shot = name => page.screenshot({ path: path.join(m.out, `${name}.png`) });
page.on('pageerror', error => errors.push(error.message));
page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
try {
  await page.setViewportSize({ width: 1280, height: 900 });
  await button('新建文件夹').click();
  await page.getByRole('textbox', { name: '文件夹名称' }).fill('隔离目录');
  await button('保存文件夹').click();
  const filter = page.getByRole('combobox', { name: '文件夹筛选' });
  const folderId = (await filter.selectOption({ label: '隔离目录' }))[0];
  await button('新建笔记', page.locator('#workspace-navigation')).click();
  const currentTab = page.getByRole('tablist', { name: '已打开文档' }).getByRole('tab', { selected: true });
  const body = page.getByRole('textbox', { name: '笔记正文', exact: true });
  await body.click();
  await page.keyboard.insertText('隔离定位原稿');
  await body.press('Control+s');
  const originalEditor = await body.elementHandle();
  await filter.selectOption('__all');
  await button('目录视图').click();
  const search = page.getByRole('textbox', { name: '搜索笔记' });
  const graph = page.getByRole('tab', { name: '知识图谱' });
  await graph.click();
  const entitySearch = page.getByRole('textbox', { name: '搜索实体' });
  await entitySearch.fill('合成实体关键词');
  await searchFrom(entitySearch, async () => await graph.getAttribute('aria-selected') === 'true', 'knowledge graph');
  await page.locator('.topbar').getByRole('button', { name: 'AI 审核' }).click();
  const review = page.getByRole('region', { name: 'AI 分析审核' });
  const reviewSearch = review.getByRole('textbox', { name: '搜索分析记录' });
  await reviewSearch.fill('合成审核关键词');
  await searchFrom(reviewSearch, () => review.isVisible(), 'AI review');
  await page.getByRole('tab', { name: '思维导图' }).click();
  const map = page.locator('.map-host:not([hidden])');
  await map.waitFor();
  await page.keyboard.press('Control+k');
  await search.waitFor();
  const [mapBounds, sidebarBounds] = await Promise.all([map.boundingBox(), page.locator('#workspace-navigation').boundingBox()]);
  check('the wide document library sits next to the live standalone view', !!mapBounds && !!sidebarBounds &&
    sidebarBounds.x + sidebarBounds.width <= mapBounds.x + 1 && mapBounds.height > 400);
  await button('关闭文档库').click();
  await search.waitFor({ state: 'hidden' });
  await page.getByRole('tab', { name: '文档', exact: true }).click();
  await search.fill('隔离定位原稿');

  async function searchFrom(keyword, viewVisible, label) {
    const prior = await keyword.inputValue();
    await keyword.press('Control+k');
    await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === '搜索笔记');
    await search.fill('隔离定位原稿');
    await page.getByRole('region', { name: '笔记列表' }).getByText('隔离目录 · 隔离定位原稿', { exact: true }).waitFor();
    check(`Ctrl+K searches SQLite without navigating away from ${label}`, await viewVisible() && await keyword.inputValue() === prior);
    await shot(`desktop-library-independent-${label.replaceAll(' ', '-')}`);
    await search.press('Escape');
    check(`clearing document search preserves the ${label} keyword`, await search.inputValue() === '' && await viewVisible() && await keyword.inputValue() === prior);
  }
  await button('定位 未命名文档').click();
  const tree = page.getByRole('region', { name: '项目文档树' });
  const branch = tree.getByRole('group', { name: '隔离目录', exact: true });
  await branch.getByRole('button', { name: /未命名文档/ }).waitFor();
  check('exact lookup resolves the live SQLite folder and leaves the global filter unchanged', await filter.inputValue() === '__all');
  await shot('desktop-library-location');
  await button('在此新建').click();
  const dialog = page.getByRole('dialog', { name: '新建文档' });
  await dialog.getByRole('textbox', { name: '文档名称' }).fill('隔离定位续写');
  await shot('desktop-library-create');
  await button('创建文档', dialog).click();
  await dialog.getByText('已创建：隔离定位续写', { exact: true }).waitFor();
  await button('在目录中查看', dialog).click();
  check('creation does not switch the active editor', (await currentTab.innerText()).includes('未命名文档') &&
    await body.evaluate((node, original) => node === original && (node.value ?? node.textContent).includes('隔离定位原稿'), originalEditor));
  await branch.getByRole('button', { name: /隔离定位续写/ }).waitFor();
  await button('目录视图').click();
  await filter.selectOption(folderId);
  const rows = page.getByRole('region', { name: '笔记列表' });
  await button('隔离定位续写', rows).waitFor();
  check('SQLite folder filter shows both original and newly created note', await button('未命名文档', rows).isVisible());
  await checkLibraryDrawer(page, check, name => shot(`desktop-${name}`));
  assert.deepEqual(errors, []);
  console.log(`${checks.length} WebView2 library checks passed: ${m.out}`);
} catch (error) {
  await shot('desktop-library-failure').catch(() => {});
  throw error;
} finally {
  fs.writeFileSync(path.join(m.out, 'library-results.json'), JSON.stringify({ checks, errors }, null, 2));
  await browser.close();
}
