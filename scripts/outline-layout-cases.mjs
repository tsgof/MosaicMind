import { openPageEditorOptions } from './page-appearance-controls.mjs';
import path from 'node:path';

export async function outlineLayoutCases(page, check, out) {
  const button = name => page.getByRole('button', { name, exact: true });
  const rail = page.getByRole('navigation', { name: '文档左侧快速导航' });
  if (process.argv.includes('--outline-layout-negative-control')) {
    await page.addStyleTag({ content: '.quick-navigation[data-outline="true"]{margin-block:0!important;padding:8px 2px!important}' });
  }
  for (const [width, theme, input, mode] of [[560, 'dark', 'compatible', '源码'], [1440, 'light', 'standard', '分栏'], [2560, 'dark', 'compatible', '阅读预览'], [1440, 'dark', 'standard', '即时编辑']]) {
    await page.setViewportSize({ width, height: 1000 });
    await page.locator('html').evaluate((n, theme) => n.dataset.theme = theme, theme);
    await openPageEditorOptions(page); await page.getByRole('combobox', { name: '正文输入方式' }).selectOption(input); await button('页面与阅读').click();
    if (await button(mode).getAttribute('aria-pressed') !== 'true') await button(mode).click();
    await button('展开文档目录').click();
    const heading = await rail.locator('.markdown-outline-header').boundingBox();
    const document = await page.locator('.markdown-document').boundingBox();
    const label = `${width}/${theme}/${input}/${mode}`;
    check(`${label}: outline has no quick navigation or bookmark icons above it`, await rail.locator('.quick-navigation-tools').count() === 0);
    check(`${label}: outline header touches the document top without empty space`, Math.abs(heading.y - document.y) < 1);
    await page.screenshot({ path: path.join(out, `outline-layout-${width}-${input}-${mode}.png`) });
    await button('收起文档目录').click();
    check(`${label}: collapsing restores only the direct directory and bookmark entries`, await rail.locator('.quick-navigation-tools > button').count() === 2 && await button('展开文档目录').isVisible() && await button('查看书签').isVisible() && await rail.locator('.markdown-outline').count() === 0);
  }
}
