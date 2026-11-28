import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { glassDesktopContext } from './glass-desktop-context.mjs';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';

const { m, page, browser } = await glassDesktopContext(process.argv[2]);
const checks = [], errors = [];
const check = (name, actual) => { assert.ok(actual, name); checks.push(name); };
page.on('pageerror', error => errors.push(error.message));
page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
const button = name => page.getByRole('button', { name, exact: true });
const controls = page.getByRole('group', { name: '窗口控制' });
const modes = page.getByRole('group', { name: 'Markdown 显示方式' });
const shot = name => page.screenshot({ path: path.join(m.out, `${name}.png`) });
const native = command => page.evaluate(command => window.__TAURI_INTERNALS__.invoke(`plugin:window|${command}`, { label: 'main' }), command);
const waitState = (command, value) => page.waitForFunction(async ({ command, value }) =>
  await window.__TAURI_INTERNALS__.invoke(`plugin:window|${command}`, { label: 'main' }) === value, { command, value });

try {
  await controls.waitFor();
  check('native caption removed after workbench starts', !await native('is_decorated'));
  if (!await modes.count()) await button('新建笔记').first().click();
  await selectMarkdownDisplay(page, '源码');
  await shot('window-light');

  await page.setViewportSize({ width: 760, height: 560 });
  check('three window buttons fit on the right of the existing header', await controls.evaluate(group => {
    const r = group.getBoundingClientRect(), h = group.closest('header').getBoundingClientRect();
    const buttons = group.querySelectorAll('button');
    return buttons.length === 3 && r.y < 5 && r.right <= innerWidth && r.right >= innerWidth - 16 && r.height <= h.height;
  }));
  check('four Markdown modes are still in the lower right', await modes.evaluate(group => {
    const r = group.getBoundingClientRect();
    return group.querySelectorAll('button').length === 4 && r.top > innerHeight - 90 && r.right <= innerWidth && r.right > innerWidth - 40;
  }));
  await button('切换深色主题').click();
  await page.locator('html[data-theme="dark"]').waitFor();
  await shot('window-dark-narrow');
  await button('最小化').focus();
  await page.keyboard.press('Tab');
  check('keyboard reaches maximize and displays its focus ring', await button('最大化').evaluate(node =>
    node === document.activeElement && node.matches(':focus-visible') && getComputedStyle(node).outlineStyle !== 'none'));
  await shot('window-keyboard');
  await page.keyboard.press('Enter');
  await button('向下还原').waitFor();
  check('maximize changes the Windows window', await native('is_maximized'));
  await button('向下还原').click();
  await button('最大化').waitFor();
  check('restore changes the Windows window', !await native('is_maximized'));

  // Exercise the native drag-region handler, not the custom caption button.
  await controls.locator('[data-tauri-drag-region]').dblclick();
  await button('向下还原').waitFor();
  check('double click on drag area maximizes', await native('is_maximized'));
  await button('向下还原').click();
  await button('最大化').waitFor();

  const body = page.getByRole('textbox', { name: '笔记正文', exact: true });
  const source = () => body.evaluate(node => node instanceof HTMLTextAreaElement ? node.value : node.cmTile.root.view.state.doc.toString());
  const draft = '窗口控制验收草稿';
  await body.fill(draft);
  assert.equal(await source(), draft);
  await page.evaluate(() => {
    window.captionCloseTrace = [];
    window.addEventListener('mosaicmind:close-stage', event => window.captionCloseTrace.push(event.detail));
  });
  await body.dispatchEvent('compositionstart', { data: '测' });
  await button('关闭窗口').evaluate(node => node.click());
  await page.waitForFunction(() => window.captionCloseTrace.some(item => item.stage === 'request' && item.state === 'blocked'));
  check('close uses the existing guard and leaves the draft open during composition', await source() === draft);
  await shot('window-close-blocked');
  await body.dispatchEvent('compositionend', { data: '' });

  await button('最小化').click();
  for (let i = 0; i < 20 && !await native('is_minimized'); i++) await new Promise(resolve => setTimeout(resolve, 100));
  check('minimize changes the Windows window', await native('is_minimized'));

  // Close only after seeing the draft guard handle the first request. The runner waits for this exact process to exit.
  const closed = new Promise(resolve => page.once('close', resolve));
  await button('关闭窗口').evaluate(node => node.click()).catch(error => { if (!page.isClosed()) throw error; });
  let deadline;
  try {
    await Promise.race([closed, new Promise((_, reject) => { deadline = setTimeout(() => reject(Error('Guarded close retry timed out')), 10000); })]);
  } finally { clearTimeout(deadline); }
  checks.push('normal close succeeds once the protection clears');
  assert.deepEqual(errors, []);
  console.log(`${checks.length} checks passed, ${errors.length} browser errors`);
} finally {
  fs.writeFileSync(path.join(m.out, 'window-controls-results.json'), JSON.stringify({ checks, errors }, null, 2));
  await browser.close();
}
