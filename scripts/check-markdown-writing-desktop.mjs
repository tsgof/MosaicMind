import { openPageEditorOptions } from './page-appearance-controls.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { watchWorkspaceViewport } from './check-workspace-viewport.mjs';
import { firstDocumentPaint } from './check-markdown-paint-switch.mjs';
import { verifyLiveExitFrames } from './check-markdown-live-exit.mjs';
import { glassDesktopContext } from './glass-desktop-context.mjs';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';
import { checkNarrowModeSelector } from './ui-workbench-cases.mjs';
import { writingFixture } from './check-markdown-writing-prototype.mjs';

const { m, page, browser } = await glassDesktopContext(process.argv[2]);
const errors = [], checks = [];
page.on('pageerror', error => errors.push(error.message));
page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
const button = name => page.getByRole('button', { name, exact: true });
const mode = name => selectMarkdownDisplay(page, name);
const check = (name, pass) => { assert.ok(pass, name); checks.push(name); };
const shot = name => page.screenshot({ path: path.join(m.out, `${name}.png`) });
const content = page.locator('.cm-content');
const source = () => content.evaluate(node => node.cmTile.root.view.state.doc.toString());
const select = text => content.evaluate((node, text) => {
  const view = node.cmTile.root.view, from = view.state.doc.toString().indexOf(text);
  if (from < 0) throw new Error(`Missing selection: ${text}`);
  view.dispatch({ selection: { anchor: from + text.length, head: from }, scrollIntoView: true });
}, text);

try {
  await page.setViewportSize({ width: 1440, height: 900 });
  const preferences = page.getByRole('dialog', { name: 'AI 与外部连接' });
  if (await preferences.count()) await preferences.press('Escape');
  await button('新建笔记').first().click();
  const toolbar = page.getByRole('group', { name: 'Markdown 写作工具' });
  await toolbar.waitFor();
  check('production workbench boots with the redesigned toolbar and no secondary formats row',
    await toolbar.isVisible() && await page.getByRole('toolbar', { name: 'Markdown 格式' }).count() === 0 && !await button('文档操作菜单').count() && await button('文件').isVisible());
  const inspector = page.getByRole('complementary', { name: '当前内容检视器' });
  const fileMenu = button('文件');
  const header = page.getByRole('toolbar', { name: '源码编辑' });
  const title = page.getByRole('tablist', { name: '已打开文档' }).getByRole('tab', { selected: true });
  check('title moved to the document strip; toolbar keeps appearance and no directory trigger',
    (await title.boundingBox()).y < (await header.boundingBox()).y &&
    !await header.locator('[data-document-title]').count() && !await header.getByRole('button', { name: /目录/ }).count());
  if (!await button('展开文档目录').isVisible()) await button('展开快速导航').click();
  await button('展开文档目录').press('Enter');
  await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === '收起文档目录');
  check('directory still opens from left navigation with keyboard focus', await button('收起文档目录').isVisible());
  await page.keyboard.press('Enter');
  const details = page.getByRole('dialog', { name: '文档详情' });
  const openDetails = async () => { await fileMenu.press('Enter'); await page.getByRole('menuitem', { name: '文档详情…' }).click(); };
  check('document view removes the inspector, its toggle and its reserved column', !await inspector.count() && !await button('显示检视器').count() &&
    !await button('切换隐藏检视器').count() && await page.locator('.workspace-grid').getAttribute('data-inspector') === 'false');
  await shot('production-document-without-inspector');
  await openDetails();
  await details.getByRole('heading', { name: '来源证据' }).waitFor();
  check('document details shows attributes, revision, source evidence and keyboard close', await details.getByText('版本', { exact: true }).isVisible() &&
    await details.getByText('字符数', { exact: true }).isVisible() && await details.getByRole('button', { name: '关闭' }).evaluate(button => button === document.activeElement));
  await shot('production-document-details');
  await page.keyboard.press('Escape'); await details.waitFor({ state: 'hidden' });
  check('closing details returns focus to File', await fileMenu.evaluate(button => button === document.activeElement));
  await page.getByRole('tab', { name: '知识图谱' }).click();
  if (!await inspector.isVisible()) await button('显示检视器').click();
  check('knowledge graph keeps its inspector and toggle', await inspector.isVisible() && await button('切换隐藏检视器').isVisible());
  await page.getByRole('tab', { name: '文档', exact: true }).click();
  check('returning to the document does not bring back the inspector', !await inspector.count());
  await mode('源码');
  await openPageEditorOptions(page);
  await page.getByRole('combobox', { name: '正文输入方式' }).selectOption('compatible');
  await button('页面与阅读').click();
  await page.locator('textarea.markdown-native-input').fill(writingFixture);
  await select('格式目标');
  await button('标题').press('Enter');
  await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter');
  check('keyboard heading changes only the chosen paragraph', await source() === writingFixture.replace('格式目标', '## 格式目标'));
  await button('撤销编辑').click();
  check('one undo restores heading source', await source() === writingFixture);

  await select('待链接文本');
  const before = await content.evaluate(n => n.cmTile.root.view.state.selection.toJSON());
  await button('链接').click();
  await page.getByRole('textbox', { name: '链接地址' }).fill('https://example.test/draft');
  await page.keyboard.press('Escape');
  check('link cancel preserves source and backward selection', await source() === writingFixture &&
    JSON.stringify(await content.evaluate(n => n.cmTile.root.view.state.selection.toJSON())) === JSON.stringify(before));
  await button('图示').click();
  check('diagram menu draws local SVG previews', await button('柱状图模板').locator('svg').isVisible());
  await shot('production-diagram-picker');
  await page.keyboard.press('Escape');

  await button('表格').click(); await button('文中表格…').click();
  await page.getByRole('button', { name: /模块 \/ 缺陷数/ }).click();
  await button('右侧插入列').click();
  await button('关闭表格编辑').click(); await button('放弃并关闭').click();
  check('the selected table can stage and discard without editing the source', await source() === writingFixture);

  await mode('阅读预览');
  check('reading shows only the reading controls', !await toolbar.isVisible() && await page.getByText('只读', { exact: true }).isVisible());
  await button('继续写作').click();
  check('continue writing resumes source mode', await button('源码').getAttribute('aria-pressed') === 'true');
  await page.setViewportSize({ width: 820, height: 850 });
  await page.locator('[data-compact-writing="true"]').waitFor();
  check('narrow workbench keeps the document menu, mode buttons and named object actions visible',
    !await button('文档操作菜单').count() && await button('文件').isVisible() && await page.getByRole('group', { name: 'Markdown 显示方式' }).getByRole('button').count() === 4 &&
    await button('表格').isVisible() && await button('图示').isVisible() && await button('插入').isVisible());
  await checkNarrowModeSelector(page, check, shot);
  await button('插入').press('Enter');
  check('narrow named Insert opens the resource chooser entry', await button('图片或附件…').isVisible());
  await shot('production-narrow-insert');
  await page.keyboard.press('Escape');
  check('Escape returns to the Insert trigger', await button('插入').evaluate(node => node === document.activeElement));
  await openDetails();
  check('narrow document details keeps close reachable', await details.getByRole('button', { name: '关闭' }).isVisible());
  await shot('production-narrow-details');
  await page.keyboard.press('Escape');
  if (process.argv.includes('--live-exit')) {
    await page.setViewportSize({ width: 1440, height: 900 });
    await button('文字颜色').click();
    await page.getByRole('tab', { name: '背景', exact: true }).click();
    await page.getByRole('combobox', { name: '阅读增强' }).selectOption('glass');
    await page.keyboard.press('Escape');
    await mode('分栏');
    await page.locator('.markdown-preview-body h2').first().waitFor();
    await verifyLiveExitFrames(page, check, shot, 'compatible');
  }
  if (process.argv.includes('--paint-switch')) {
    await page.setViewportSize({ width: 1440, height: 900 });
    await button('文字颜色').click();
    await page.getByRole('tab', { name: '背景', exact: true }).click();
    await page.getByRole('combobox', { name: '阅读增强' }).selectOption('glass');
    await button('图片').click();
    const png = await page.evaluate(() => {
      const canvas = document.createElement('canvas'); canvas.width = 240; canvas.height = 120;
      const ctx = canvas.getContext('2d'); ctx.fillStyle = '#b8a2bd'; ctx.fillRect(0, 0, 240, 120);
      return canvas.toDataURL().split(',')[1];
    });
    await page.getByLabel('上传背景图片', { exact: true }).setInputFiles({ name: 'paint-switch.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
    await page.locator('.appearance-image-name').filter({ hasText: 'paint-switch.png' }).waitFor();
    await page.keyboard.press('Escape');
    await page.locator('.markdown-adaptive-glass[data-status="adaptive"]').waitFor();
    const original = await source();
    await mode('即时编辑');
    if (await button('显示导航').isVisible()) await button('显示导航').click();
    await shot('document-before-switch');
    const next = await firstDocumentPaint(page, () => button('新建笔记').first().click());
    check('new note replacement commit keeps sampled glass and opens a fresh source', next?.appearance === 'adaptive' && next.source !== original);
    await shot('document-after-switch');
  }
  if (process.argv.includes('--viewport')) {
    for (const width of [1280, 780]) {
      await page.setViewportSize({ width, height: width === 1280 ? 820 : 560 });
      if (width < 1050 && await button('隐藏导航').isVisible()) await button('隐藏导航').click();
      for (const target of ['源码', '分栏', '阅读预览']) {
        await mode('即时编辑');
        const overflow = await watchWorkspaceViewport(page, () => mode(target));
        check(`${width} live to ${target}: no outer viewport scrollbar ${JSON.stringify(overflow)}`, !overflow.count);
      }
      if (await button('显示导航').isVisible()) await button('显示导航').click();
      const other = page.locator('.note-list-item:not(.selected)').first();
      if (!await other.count()) await button('新建笔记').first().click();
      await mode('即时编辑');
      const overflow = await watchWorkspaceViewport(page, async () => {
        const previous = await page.locator('.cm-editor').elementHandle();
        await other.click();
        await page.waitForFunction(node => {
          const current = document.querySelector('.cm-editor');
          return current && current !== node;
        }, previous);
      });
      check(`${width}: document switch keeps viewport fixed ${JSON.stringify(overflow)}`, !overflow.count);
      await page.locator('.markdown-preview[aria-busy="false"]').waitFor();
      await shot(`desktop-viewport-${width}`);
    }
  }
  if (process.argv.includes('--document-tabs')) {
    await page.setViewportSize({ width: 1280, height: 780 });
    const tabs = page.getByRole('tablist', { name: '已打开文档' });
    await mode('源码');
    await title.press('F2');
    await page.getByRole('textbox', { name: '新文档名称' }).fill('多文档草案 A');
    await button('保存名称').click();
    await page.getByRole('dialog', { name: '重命名文档' }).waitFor({ state: 'hidden' });
    const first = tabs.getByRole('tab', { name: /^多文档草案 A/ });
    await first.waitFor();
    const before = await source();
    const editor = page.getByRole('textbox', { name: '笔记正文', exact: true });
    await editor.fill(before + '\n隔离标签撤销');
    await page.waitForFunction(() => document.querySelector('.cm-content')?.cmTile?.root.view.state.doc.toString().includes('隔离标签撤销'));
    await fileMenu.click();
    await page.getByRole('menuitem', { name: /^新建文档/ }).click();
    const second = tabs.getByRole('tab', { name: /^未命名文档/ });
    await second.waitFor();
    await mode('阅读预览');
    await first.press('Enter');
    await tabs.getByRole('tab', { name: /^多文档草案 A/, selected: true }).waitFor();
    check('WebView2 restores the document mode and edits from a background tab', (await source()).includes('隔离标签撤销') &&
      await button('源码').getAttribute('aria-pressed') === 'true' && await second.locator('svg.lucide-book-open').count() === 1);
    await editor.press('Control+z');
    check('WebView2 restores the original document undo history', await source() === before);
    await shot('production-document-tabs');
    await second.press('Delete');
    await second.waitFor({ state: 'detached' });
    check('closing a background tab leaves the current editor untouched', await first.getAttribute('aria-selected') === 'true' && await source() === before);
  }
  assert.deepEqual(errors, []);
  console.log(`${checks.length} production WebView2 checks passed`);
} catch (error) {
  await shot('production-writing-failure').catch(() => {});
  throw error;
} finally {
  fs.writeFileSync(path.join(m.out, 'writing-production-results.json'), JSON.stringify({ checks, errors }, null, 2));
  await browser.close();
}
