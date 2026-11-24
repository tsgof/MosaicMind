import { openPageEditorOptions } from './page-appearance-controls.mjs';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { glassDesktopContext } from './glass-desktop-context.mjs';
import { liveJumpFixture, verifyLiveJump } from './quick-navigation-live-jump.mjs';

const { m, page, browser } = await glassDesktopContext(process.argv[2]);
const checks = [], errors = [];
page.on('pageerror', error => errors.push(error.message));
page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
const button = name => page.getByRole('button', { name, exact: true });
const shot = name => page.screenshot({ path: path.join(m.out, `${name}.png`) });
try {
  await page.setViewportSize({ width: 1248, height: 813 });
  const preferences = page.getByRole('dialog', { name: 'AI 与外部连接' });
  if (await preferences.count()) await preferences.press('Escape');
  if (await button('显示导航').isVisible()) await button('显示导航').click();
  await button('新建笔记').first().click();
  await button('源码').click();
  await button('文字颜色').click();
  await page.getByRole('tab', { name: '背景', exact: true }).click();
  await page.getByRole('combobox', { name: '阅读增强' }).selectOption('glass');
  await button('图片').click();
  const png = await page.evaluate(() => {
    const c = document.createElement('canvas'); c.width = 512; c.height = 256;
    const ctx = c.getContext('2d'), fill = ctx.createLinearGradient(0, 0, 512, 256);
    fill.addColorStop(0, '#8fa4b8'); fill.addColorStop(.6, '#ddd2c9'); fill.addColorStop(1, '#999ba3');
    ctx.fillStyle = fill; ctx.fillRect(0, 0, 512, 256); return c.toDataURL().split(',')[1];
  });
  await page.getByLabel('上传背景图片', { exact: true }).setInputFiles({ name: 'navigation-synthetic.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
  await page.locator('.appearance-image-name').filter({ hasText: 'navigation-synthetic.png' }).waitFor();
  await page.keyboard.press('Escape');
  await page.locator('.markdown-adaptive-glass[data-status="adaptive"]').waitFor();
  await page.locator('.cm-content').evaluate((node, source) => {
    const view = node.cmTile.root.view;
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: source } });
  }, liveJumpFixture(fs.readFileSync('markdown-test-suite.md', 'utf8')));
  await page.keyboard.press('Control+s');
  await page.locator('.statusbar').getByText('正文 · 已保存在本机', { exact: true }).waitFor();
  await verifyLiveJump(page, (name, pass) => { assert.ok(pass, name); checks.push(name); }, shot, async channel => {
    await openPageEditorOptions(page);
    await page.getByRole('combobox', { name: '正文输入方式' }).selectOption(channel);
    await button('页面与阅读').click();
  });
  assert.deepEqual(errors, []);
  console.log(`${checks.length} live navigation WebView2 checks passed`);
} catch (error) {
  await shot('failure').catch(() => {});
  throw error;
} finally {
  fs.writeFileSync(path.join(m.out, 'live-jump-results.json'), JSON.stringify({ checks, errors }, null, 2));
  await browser.close();
}
