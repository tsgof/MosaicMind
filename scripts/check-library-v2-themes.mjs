import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { glassDesktopContext } from './glass-desktop-context.mjs';

const [manifest, mode] = process.argv.slice(2);
assert.ok(['app', 'system-contrast', 'system-reduced'].includes(mode));
// CDP attachment otherwise overrides the browser's real system media preferences.
const { m, page, browser } = await glassDesktopContext(manifest, { noDefaults: true });
const errors = [], results = [];
page.on('pageerror', e => errors.push(e.message));
page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
const library = page.getByRole('region', { name: '本地文件夹', exact: true });
const button = (name, container = page) => container.getByRole('button', { name, exact: true });
const root = path.join(m.out, 'Synthetic theme materials');
const note = path.join(root, 'Appearance.md');
const text = '# Synthetic theme file\r\n';
const shot = name => page.screenshot({ path: path.join(m.out, `${name}.png`) });
const settings = page.getByRole('dialog', { name: '工作台设置', exact: true });
const drawer = page.getByRole('dialog', { name: '文档库', exact: true });
const toggleLibrary = page.locator('button[aria-controls="workspace-navigation"]');
const original = button('打开原件：Appearance.md', library);
const menu = button('更多文件操作：Appearance.md', library);
const count = () => page.evaluate(async () => (await window.__TAURI_INTERNALS__.invoke('plugin:sql|select', {
  db: 'sqlite:mosaicmind.db', query: 'SELECT count(*) AS n FROM notes', values: [],
}))[0].n);
const appearance = () => page.evaluate(() => ({ theme: document.documentElement.dataset.theme,
  stored: localStorage.getItem('mosaicmind-theme'), forced: matchMedia('(forced-colors: active)').matches,
  reduced: matchMedia('(prefers-reduced-motion: reduce)').matches, scheme: getComputedStyle(document.documentElement).colorScheme,
  width: innerWidth, height: innerHeight, dpr: devicePixelRatio, webview: navigator.userAgent,
}));

async function setTheme(theme) {
  await button('工作台设置：主题与纸面').click();
  const target = button(theme === 'dark' ? '深色' : '浅色', settings);
  await target.click();
  assert.equal(await target.getAttribute('aria-pressed'), 'true');
  await page.waitForFunction(theme => document.documentElement.dataset.theme === theme && localStorage.getItem('mosaicmind-theme') === theme, theme);
  await button('关闭工作台设置', settings).click();
  await settings.waitFor({ state: 'hidden' });
}
async function inspectFocus(control) {
  const style = await control.evaluate(el => {
    const css = getComputedStyle(el);
    return { focused: el === document.activeElement, focusVisible: el.matches(':focus-visible'), outline: css.outlineStyle,
      width: Number.parseFloat(css.outlineWidth), color: css.outlineColor };
  });
  assert.ok(style.focused && style.focusVisible && style.outline !== 'none' && style.width > 0, JSON.stringify(style));
  return style;
}
try {
  assert.equal(await count(), 0);
  await page.bringToFront();
  await page.setViewportSize({ width: 1280, height: 900 });
  if (!await library.isVisible()) await toggleLibrary.click();
  const connect = button('连接本地文件夹…', library);
  await connect.waitFor();
  if (!fs.existsSync(note)) {
    assert.equal(mode, 'app');
    fs.mkdirSync(root);
    fs.writeFileSync(note, text, { flag: 'wx' });
    const picker = promisify(execFile)('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File',
      'scripts/appearance-native-picker.ps1', '-Manifest', manifest, '-File', root, '-Folder'], { windowsHide: true, timeout: 45000 });
    void picker.catch(() => {});
    await connect.click();
    await picker;
  }
  const folder = button('Synthetic theme materials', library);
  await folder.waitFor();
  await folder.press('ArrowRight');
  await original.waitFor();
  for (const theme of ['light', 'dark']) {
    await setTheme(theme);
    for (const [width, height] of [[1280, 900], [760, 560]]) {
      await page.setViewportSize({ width, height });
      if (width === 760 && !await drawer.isVisible()) await toggleLibrary.click();
      const state = await appearance();
      assert.equal(state.theme, theme);
      assert.equal(state.stored, theme);
      assert.equal(state.forced, mode === 'system-contrast', JSON.stringify(state));
      assert.equal(state.reduced, mode === 'system-reduced', JSON.stringify(state));
      if (width === 760) await drawer.waitFor();
      if (await folder.getAttribute('aria-expanded') === 'false') await folder.press('ArrowRight');
      const prefix = `${mode}-${theme}-${width}`;
      await original.press('Tab');
      const focus = await inspectFocus(menu);
      await menu.press('Enter');
      const copy = button('导入为项目副本…', library);
      await inspectFocus(copy);
      await shot(`${prefix}-menu`);
      await copy.press('Enter');
      const copyDialog = page.getByRole('dialog', { name: '导入为项目副本', exact: true });
      await button('确认导入为项目副本', copyDialog).waitFor();
      await shot(`${prefix}-copy`);
      await button('取消本批', copyDialog).click();
      await copyDialog.waitFor({ state: 'hidden' });
      assert.equal(await menu.evaluate(el => el === document.activeElement), true, `${prefix} cancel copy returns to menu`);
      await original.press('Enter');
      const originalDialog = page.getByRole('dialog', { name: '外部 Markdown 预检', exact: true });
      await button('确认编辑原文件', originalDialog).waitFor();
      assert.ok((await originalDialog.innerText()).includes(note));
      await shot(`${prefix}-original`);
      await button('取消', originalDialog).click();
      await originalDialog.waitFor({ state: 'hidden' });
      assert.equal(await original.evaluate(el => el === document.activeElement), true, `${prefix} cancel original returns to file`);
      assert.equal(await count(), 0);
      assert.deepEqual(fs.readFileSync(note), Buffer.from(text));
      results.push({ state, focus, previewAndCancelBoth: true, zeroNotesAndDiskUnchanged: true });
      if (width === 760) {
        await page.keyboard.press('Escape');
        await drawer.waitFor({ state: 'hidden' });
        await page.setViewportSize({ width: 1280, height: 900 });
        if (!await library.isVisible()) await toggleLibrary.click();
      }
    }
  }
  assert.deepEqual(errors, []);
  console.log(`Passed ${mode}: ${results.length} theme/viewport combinations`);
} catch (error) {
  await shot(`${mode}-failure`).catch(() => {});
  throw error;
} finally {
  fs.writeFileSync(path.join(m.out, `themes-${mode}.json`), JSON.stringify({ results, errors }, null, 2));
  await browser.close();
}
