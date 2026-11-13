// Run only with the identity manifest produced for an independent synthetic app.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { execFile, execFileSync } from 'node:child_process';
import { checkReadingPlate } from './check-reading-plate.mjs';
import { checkTextHalo } from './check-text-halo.mjs';
import { checkReadingEnhancement } from './check-reading-enhancement.mjs';
import { checkTitleBackdrop } from './check-title-backdrop.mjs';
const manifest = JSON.parse(fs.readFileSync(process.argv[2], 'utf8').replace(/^\uFEFF/, ''));
const phase = process.argv[3] ?? 'after';
const { out, appId, pid, executable, startedAt, port } = manifest;
assert.ok(appId.startsWith('com.mosaicmind.releasesmoke.appearance'));
const require = createRequire(path.resolve('docs/audit/browser-runtime/node_modules/runtime.cjs'));
const { chromium } = require('playwright');
const browser = await chromium.connectOverCDP('http://127.0.0.1:' + port);
const context = browser.contexts()[0], page = context.pages().find(p => p.url().includes('tauri.localhost'));
const errors = [], checks = [];
const check = (name, value) => { checks.push({ name, passed: !!value }); };
const shot = name => page.screenshot({ path: path.join(out, phase + '-' + name + '.png') });
page.on('pageerror', e => errors.push(e.message));
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
try {
  const identity = await page.evaluate(() => window.__TAURI_INTERNALS__.invoke('draft_recovery_environment', {}));
  const actual = JSON.parse(execFileSync('powershell', ['-NoProfile', '-Command', `Get-Process -Id ${Number(pid)} | Select-Object Id,Path,@{Name='startedAt';Expression={$_.StartTime.ToString('o')}} | ConvertTo-Json`], { encoding: 'utf8' }));
  assert.equal(actual.Path.toLowerCase(), executable.toLowerCase()); assert.equal(Date.parse(actual.startedAt), Date.parse(startedAt));
  assert.equal(identity.appId, appId); assert.equal(identity.pid, pid);
  assert.equal(path.resolve(identity.database).toLowerCase(), path.join(process.env.APPDATA, appId, 'mosaicmind.db').toLowerCase());
  fs.writeFileSync(path.join(out, 'verified-identity.json'), JSON.stringify({ ...identity, ...actual }, null, 2));
  if (!await page.locator('.cm-editor').count()) {
    if (phase.endsWith('restart')) await page.locator('.note-list-item').first().click();
    else await page.locator('[aria-label="新建笔记"]').click();
  }
  await page.locator('.cm-editor').waitFor({ state: 'attached' });
  const open = async () => { if (!await page.getByRole('dialog', { name: '文字与背景', exact: true }).count()) await page.getByRole('button', { name: '文字颜色', exact: true }).click(); };
  const source = '颜色目标\n\n其他段落';
  if (phase === 'title') {
    await checkTitleBackdrop(page, check, shot, { desktop: true });
  } else if (phase === 'enhancement' || phase.startsWith('enhancement-final')) {
    const pixels = path.join(out, phase + '-pixels-' + Date.now()); fs.mkdirSync(pixels, { recursive: true });
    await checkReadingEnhancement(page, check, shot, { desktop: true, artifact: (name, bytes, ext = 'png') => fs.writeFileSync(path.join(pixels, name + '.' + ext), bytes) });
    await page.waitForTimeout(1000);
    const rows = await page.evaluate(() => window.__TAURI_INTERNALS__.invoke('plugin:sql|select', { db: 'sqlite:mosaicmind.db', query: 'SELECT value_json FROM app_settings WHERE key=$1', values: ['markdown.editor.appearance.v1'] }));
    const saved = JSON.parse(rows[0].value_json);
    check('SQLite persists the authoritative mode and retained parameters', saved.readingEnhancement.mode === 'blur' && saved.readingEnhancement.blur.strength === 12 && saved.readingEnhancement.blur.spread === 14 && saved.readingPlate.opacity === 70 && saved.textHalo.radius === 8);
  } else if (phase === 'enhancement-restart') {
    const preview = page.getByRole('button', { name: '阅读预览', exact: true });
    if (await preview.getAttribute('aria-pressed') !== 'true') await preview.click();
    await page.locator('.markdown-preview-body h1').waitFor();
    await page.waitForTimeout(400);
    check('restart restores exclusive blur with no plate or halo', await page.locator('.markdown-panes').evaluate(n => n.dataset.readingEnhancement === 'blur' && !!n.closest('.markdown-document').querySelector('.markdown-local-background-blur') && !n.hasAttribute('data-reading-plate') && !n.hasAttribute('data-text-halo') && getComputedStyle(n.closest('.markdown-document'), '::after').display === 'none'));
    const capture = await page.locator('.markdown-panes').screenshot(); fs.writeFileSync(path.join(out, 'restart-blur.png'), capture);
    await shot('restored-mode');
  } else if (phase === 'halo' || phase.startsWith('halo-final')) {
    await checkTextHalo(page, check, shot, { desktop: true, artifact: (name, buffer) => fs.writeFileSync(path.join(out, phase + '-pixels-' + name + '.png'), buffer) });
    await page.waitForTimeout(800);
    const rows = await page.evaluate(() => window.__TAURI_INTERNALS__.invoke('plugin:sql|select', { db: 'sqlite:mosaicmind.db', query: 'SELECT value_json FROM app_settings WHERE key=$1', values: ['markdown.editor.appearance.v1'] }));
    const saved = JSON.parse(rows[0].value_json);
    check('SQLite persists halo and reading plate independently', saved.textHalo.tone === 'light' && saved.textHalo.radius === 6 && saved.textHalo.opacity === 75 && saved.readingPlate.opacity === 30);
  } else if (phase === 'halo-restart') {
    await page.getByRole('button', { name: '阅读预览', exact: true }).click();
    await page.locator('.markdown-preview-body p').first().waitFor();
    check('restart restores real text halo', await page.locator('.markdown-preview-body p').first().evaluate(n => getComputedStyle(n).textShadow !== 'none' && getComputedStyle(n).filter === 'none'));
    check('restart restores independent halo radius, strength and plate', await page.locator('.markdown-panes').evaluate(n => n.dataset.textHalo === 'light' && n.style.getPropertyValue('--text-halo-radius') === '6px' && n.style.getPropertyValue('--text-halo-opacity') === '75%' && n.style.getPropertyValue('--reading-plate-opacity') === '30%'));
    await shot('persisted-halo');
  } else if (phase === 'plate' || phase.startsWith('plate-final')) {
    await page.getByRole('button', { name: '源码', exact: true }).click();
    await page.locator('.markdown-native-input').fill('# 阅读底板验收\n\n' + Array.from({ length: 60 }, (_, i) => `第${i + 1}段：这是一份独立的合成阅读文档，用于验证底板、图片和滚动。`).join('\n\n'));
    await checkReadingPlate(page, check, shot, { desktop: true });
    await page.waitForTimeout(800);
    const rows = await page.evaluate(() => window.__TAURI_INTERNALS__.invoke('plugin:sql|select', { db: 'sqlite:mosaicmind.db', query: 'SELECT value_json FROM app_settings WHERE key=$1', values: ['markdown.editor.appearance.v1'] }));
    const saved = JSON.parse(rows[0].value_json);
    check('SQLite persists plate and original background effects independently', saved.readingPlate.tone === 'light' && saved.readingPlate.opacity === 80 && saved.backdrop.blur === 36 && saved.backdrop.tint === 75);
  } else if (phase === 'plate-restart') {
    await page.getByRole('button', { name: '阅读预览', exact: true }).click();
    await page.locator('.markdown-preview-body p').first().waitFor();
    check('restart restores plate paint and contrasting actual text', await page.locator('.markdown-panes').evaluate(n => n.dataset.readingPlate === 'light' && n.style.getPropertyValue('--reading-plate-opacity') === '80%' && getComputedStyle(n.querySelector('.markdown-preview-pane')).backgroundImage.includes('linear-gradient'))
      && await page.locator('.markdown-preview-body p').first().evaluate(n => getComputedStyle(n).color === 'rgb(29, 41, 39)'));
    check('restart preserves the image without global blur', await page.locator('.markdown-panes').evaluate(n => getComputedStyle(n.closest('.markdown-document'), '::before').backgroundImage.includes('data:image/') && !getComputedStyle(n.closest('.markdown-document'), '::after').backdropFilter.includes('blur(')));
    await shot('persisted-plate');
  } else if (phase === 'restart') {
    await page.getByRole('button', { name: '阅读预览', exact: true }).click();
    await page.locator('.markdown-preview-body p').first().waitFor();
    check('restart keeps text color in actual rendered preview', await page.locator('.markdown-preview-body p').first().evaluate(n => getComputedStyle(n).color) === 'rgb(142, 68, 173)');
    check('restart keeps selected image', await page.locator('.markdown-panes').evaluate(n => getComputedStyle(n.closest('.markdown-document'), '::before').backgroundImage.includes('data:image/')));
    await shot('persisted-preview');
  } else {
  await open(); await page.getByRole('tab', { name: '背景', exact: true }).click();
  await page.getByRole('combobox', { name: '阅读增强', exact: true }).selectOption('off'); await page.keyboard.press('Escape');
  for (const [index, mode] of ['源码', '分栏', '即时编辑', '阅读预览'].entries()) {
    await page.getByRole('button', { name: '源码', exact: true }).click();
    const input = page.locator('.markdown-native-input');
    await input.fill(source); await input.focus(); await page.keyboard.press('Control+Home');
    await page.getByRole('button', { name: mode, exact: true }).click();
    await open(); await page.getByRole('tab', { name: '文字', exact: true }).click();
    const color = ['#d6214e', '#285fcd', '#197646', '#8e44ad'][index];
    const apply = page.getByRole('button', { name: '应用颜色', exact: true });
    check(mode + ': default color remains available', await apply.isEnabled());
    if (await apply.isEnabled()) { await page.getByRole('textbox', { name: '文字颜色 HEX' }).fill(color); await apply.click(); }
    else await page.keyboard.press('Escape');
    await page.waitForTimeout(500);
    check(mode + ': default color leaves exact source untouched', await page.evaluate(() => document.querySelector('.cm-content').cmTile.root.view.state.doc.toString()) === source);
    const expected = ['rgb(214, 33, 78)', 'rgb(40, 95, 205)', 'rgb(25, 118, 70)', 'rgb(142, 68, 173)'][index];
    check(mode + ': actual text inherits default color', await page.locator(mode === '阅读预览' ? '.markdown-preview-body p' : '.markdown-native-input').first().evaluate(n => getComputedStyle(n).color) === expected);
    await shot(mode + '-default-color');
  }
  for (const [index, mode] of ['源码', '分栏', '即时编辑', '阅读预览'].entries()) {
    await page.getByRole('button', { name: mode, exact: true }).click();
    await open(); await page.getByRole('tab', { name: '背景', exact: true }).click();
    await page.getByRole('button', { name: '图片', exact: true }).click();
    const replacement = await page.evaluate(i => {
      const c = document.createElement('canvas'); c.width = 800; c.height = 600;
      const ctx = c.getContext('2d'); ctx.fillStyle = i % 2 ? '#30b557' : '#ff7700'; ctx.fillRect(0, 0, 400, 600);
      ctx.fillStyle = i % 2 ? '#ca42df' : '#0077ff'; ctx.fillRect(400, 0, 400, 600);
      ctx.fillStyle = '#dddda8'; for (let y = 0; y < 600; y += 8) for (let x = 0; x < 800; x += 8) ctx.fillRect(x, y, 3, 3);
      return c.toDataURL().split(',')[1];
    }, index);
    const fixture = path.join(out, `合成背景${index}.png`);
    fs.writeFileSync(fixture, Buffer.from(replacement, 'base64'));
    if (phase.startsWith('after') && index === 0) {
      const picker = new Promise((resolve, reject) => execFile('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', 'scripts/appearance-native-picker.ps1', '-Manifest', path.resolve(process.argv[2]), '-Image', fixture], { windowsHide: true }, (error, stdout, stderr) => error ? reject(new Error(stderr || stdout || error.message)) : resolve()));
      void picker.catch(() => undefined);
      await page.getByRole('button', { name: /更换本地图片|选择本地图片/ }).click();
      await picker;
      check('real system image picker confirmed the synthetic file', fs.existsSync(fixture + '.picker.json'));
    } else await page.getByLabel('上传背景图片', { exact: true }).setInputFiles(fixture);
    await page.waitForTimeout(800);
    check(mode + ': image replaced', await page.locator('.appearance-image-name').textContent().catch(() => '') === `合成背景${index}.png`);
    await page.getByRole('combobox', { name: '阅读增强', exact: true }).selectOption('off');
    await shot(mode + '-background-controls');
    await page.keyboard.press('Escape');
    check(mode + ': input does not cover backdrop', await page.locator('.markdown-native-input').evaluate(n => getComputedStyle(n).backgroundColor === 'rgba(0, 0, 0, 0)'));
    const pane = await page.locator('.markdown-panes').boundingBox();
    const clip = { x: pane.x + 32, y: pane.y + 4, width: 180, height: 120 };
    const clear = await page.screenshot({ clip });
    await open(); await page.getByRole('combobox', { name: '阅读增强', exact: true }).selectOption('blur'); await page.keyboard.press('Escape');
    await page.waitForTimeout(150);
    const frosted = await page.screenshot({ clip });
    check(mode + ': local background blur changes visible pixels', !clear.equals(frosted));
    await shot(mode + '-frosted-workspace');
  }
  await page.waitForTimeout(1000);
  const rows = await page.evaluate(() => window.__TAURI_INTERNALS__.invoke('plugin:sql|select', { db: 'sqlite:mosaicmind.db', query: 'SELECT value_json FROM app_settings WHERE key=$1', values: ['markdown.editor.appearance.v1'] }));
  const saved = JSON.parse(rows[0].value_json);
  check('SQLite persists the last default color and image', saved.textColor === '#8e44ad' && saved.backdrop.name === '合成背景3.png');
  }
} finally {
  fs.writeFileSync(path.join(out, phase + '-desktop-results.json'), JSON.stringify({ checks, errors }, null, 2));
  await browser.close();
}
assert.ok(checks.every(c => c.passed), JSON.stringify(checks.filter(c => !c.passed)));
assert.deepEqual(errors, []);
console.log(JSON.stringify({ passed: checks.length, errors: errors.length, out }));
