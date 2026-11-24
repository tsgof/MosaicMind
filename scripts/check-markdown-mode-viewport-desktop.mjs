import { openPageEditorOptions } from './page-appearance-controls.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { glassDesktopContext } from './glass-desktop-context.mjs';
import { checkModeViewport } from './check-markdown-mode-viewport.mjs';
import { checkFractionalLiveWidth } from './check-markdown-fractional-live-width.mjs';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';

const { m, page, browser } = await glassDesktopContext(process.argv[2]);
const checks = [], errors = [];
page.on('pageerror', error => errors.push(error.message));
page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
const button = name => page.getByRole('button', { name, exact: true });
let created = false;
try {
  const preferences = page.getByRole('dialog', { name: 'AI 与外部连接' });
  if (await preferences.count()) await preferences.press('Escape');

  const setInput = async channel => {
    await openPageEditorOptions(page);
    await page.getByRole('combobox', { name: '正文输入方式' }).selectOption(channel);
    await page.getByRole('checkbox', { name: '双向滚动同步（仅分栏）' }).uncheck();
    await button('页面与阅读').click();
  };
  const check = (name, pass) => { assert.ok(pass, name); checks.push(name); };
  await page.setViewportSize({ width: 1248, height: 813 });
  if (await button('显示导航').isVisible()) await button('显示导航').click();
  await button('新建笔记').first().click();
  created = true;
  await page.locator('.cm-content').waitFor({ state: 'attached' });
  const capture = theme => name => page.screenshot({ path: path.join(m.out, `${theme}-${name}.png`) });
  for (const [theme, width] of [['dark', 1248], ['light', 760]]) {
    await page.setViewportSize({ width, height: 813 });
    const current = await page.locator('html').getAttribute('data-theme');
    if (current !== theme) await button(theme === 'dark' ? '切换深色主题' : '切换浅色主题').click();
    await selectMarkdownDisplay(page, '源码');
    if (!process.argv.includes('--fractional-only')) await checkModeViewport(page, check, capture(theme), { setInput });
  }
  if (process.argv.includes('--fractional-only')) {
    await page.setViewportSize({ width: 1248, height: 813 });
    await checkFractionalLiveWidth(page, check, capture('light'), setInput);
  }
  assert.deepEqual(errors, []);
  console.log(`${checks.length} mode viewport WebView2 checks passed`);
} finally {
  try {
    if (created) {
      await page.keyboard.press('Control+s');
      await page.locator('.statusbar').getByText('正文 · 已保存在本机', { exact: true }).waitFor();
    }
  } finally {
    fs.writeFileSync(path.join(m.out, 'mode-viewport-results.json'), JSON.stringify({ checks, errors }, null, 2));
    await browser.close();
  }
}
