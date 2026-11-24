import { openPageEditorOptions } from './page-appearance-controls.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { glassDesktopContext } from './glass-desktop-context.mjs';

const { m, page, browser } = await glassDesktopContext(process.argv[2]), phase = process.argv[3] ?? 'initial';
const checks = [], errors = [];
const check = (name, value) => { assert.ok(value, name); checks.push(name); };
const button = name => page.getByRole('button', { name, exact: true });
page.on('pageerror', e => errors.push(e.message)); page.on('console', e => { if (e.type() === 'error') errors.push(e.text()); });
const open = async () => { await button('文字颜色').click(); await page.getByRole('tab', { name: '背景', exact: true }).click(); };
try {
  await page.setViewportSize({ width: 1440, height: 1000 });
  if (!await page.locator('.cm-editor').count()) { if (phase === 'initial') await button('新建笔记').first().click(); else await page.locator('.note-list-item').first().click(); }
  await page.locator('.cm-content').waitFor({ state: 'attached' });
  if (phase === 'initial') {
    await button('源码').click(); await openPageEditorOptions(page); await page.getByRole('combobox', { name: '正文输入方式' }).selectOption('compatible'); await button('页面与阅读').click();
    const source = '# 桌面图片自动配色\n\n独立应用身份与合成正文。**强调**及[链接](https://example.com)。\n\n- 标记\n- [x] 任务\n\n> 引用\n\n| 名称 | 值 |\n| --- | --- |\n| 配色 | 42 |\n\n---\n';
    await page.locator('.markdown-native-input').fill(source); fs.writeFileSync(path.join(m.out, 'expected-source.md'), source);
    const data = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 400; c.height = 300; const p = c.getContext('2d'); const g = p.createLinearGradient(0, 0, 400, 300); g.addColorStop(0, '#521b35'); g.addColorStop(1, '#234859'); p.fillStyle = g; p.fillRect(0, 0, 400, 300); return c.toDataURL('image/png').split(',')[1]; });
    const fixture = path.join(m.out, 'synthetic-theme.png'); fs.writeFileSync(fixture, Buffer.from(data, 'base64'));
    await open(); await page.getByRole('combobox', { name: '阅读增强', exact: true }).selectOption('off'); await button('图片').click();
    const picker = new Promise((resolve, reject) => execFile('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', 'scripts/appearance-native-picker.ps1', '-Manifest', path.resolve(process.argv[2]), '-Image', fixture], { timeout: 60000 }, (error, stdout, stderr) => error ? reject(Error(stdout + stderr)) : resolve(stdout)));
    await button('选择本地图片').click(); await picker;
    await page.getByText('已应用图片配色', { exact: true }).waitFor(); await page.keyboard.press('Escape'); await button('分栏').click();
  }
  await page.waitForFunction(() => document.documentElement.dataset.imageTheme && document.querySelector('[data-theme-foreground]'));
  await page.waitForTimeout(250);
  const persisted = await page.evaluate(async () => { const rows = await window.__TAURI_INTERNALS__.invoke('plugin:sql|select', { db: 'sqlite:mosaicmind.db', query: 'SELECT value_json FROM app_settings WHERE key=$1', values: ['markdown.editor.appearance.v1'] }); return JSON.parse(rows[0].value_json); });
  check('native SQLite persists authorized image and theme configuration', persisted.backdrop.name === 'synthetic-theme.png' && persisted.imageTheme.enabled);
  const visible = await page.evaluate(() => ({ rail: [...document.querySelectorAll('.sidebar,.inspector')].map(n => ({ class: n.className, width: n.getBoundingClientRect().width })),
    accent: getComputedStyle(document.documentElement).getPropertyValue('--accent'), bindings: document.querySelectorAll('[data-theme-foreground]').length,
    checkbox: [...document.querySelectorAll('.markdown-preview-body .vector-toggle svg')].some(n => n.getBoundingClientRect().width > 0) }));
  check('desktop paints real text and visible SVG checkbox', visible.bindings > 4 && visible.checkbox);
  check('document mode keeps the library sidebar visible without mounting the inspector',
    visible.rail.some(n => n.class.includes('sidebar') && n.width > 0) && !visible.rail.some(n => n.class.includes('inspector')));
  const rail = page.getByRole('navigation', { name: '文档左侧快速导航', exact: true });
  const glass = await rail.evaluate(node => {
    const { backgroundColor, backdropFilter } = getComputedStyle(node, '::before');
    return { tint: backgroundColor, blur: backdropFilter };
  });
  const strokes = await Promise.all(['展开文档目录', '查看书签'].map(name =>
    rail.getByRole('button', { name, exact: true }).locator('svg').evaluate(node => getComputedStyle(node).stroke)));
  check('desktop compact rail keeps 12% translucency and 8px blur', glass.tint.endsWith('/ 0.12)') && glass.blur === 'blur(8px)');
  if (phase === 'restart') {
    const initial = JSON.parse(fs.readFileSync(path.join(m.out, 'rail-initial.json'), 'utf8'));
    check('desktop glass and both glyphs change from image to explicit SDK theme', glass.tint !== initial.glass.tint && strokes.every((c, i) => c !== initial.strokes[i]));
  }
  fs.writeFileSync(path.join(m.out, `rail-${phase}.json`), JSON.stringify({ glass, strokes }, null, 2));
  await rail.screenshot({ path: path.join(m.out, `rail-${phase}.png`) });
  await page.screenshot({ path: path.join(m.out, `desktop-${phase}.png`) });
  if (phase === 'restart') {
    const before = JSON.parse(fs.readFileSync(path.join(m.out, 'settings-before-restart.json'), 'utf8'));
    check('all appearance settings survive a normal native restart', JSON.stringify(persisted) === JSON.stringify(before));
    check('explicit SDK theme survives native restart', persisted.imageTheme.seed === '#2255bb');
  }
  fs.writeFileSync(path.join(m.out, `settings-${phase}.json`), JSON.stringify(persisted, null, 2));
  fs.writeFileSync(path.join(m.out, `visible-${phase}.json`), JSON.stringify(visible, null, 2));
  check('desktop console/page errors = 0', errors.length === 0); console.log(`${checks.length} ${phase} checks passed`);
} finally { fs.writeFileSync(path.join(m.out, `desktop-results-${phase}.json`), JSON.stringify({ checks, errors }, null, 2)); await browser.close(); }
