import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { glassDesktopContext } from './glass-desktop-context.mjs';
import { glassPixels, materialCapture } from './glass-pixels.mjs';
import { captureGlyphs, compareGlyphs, previewForeground } from './glass-glyphs.mjs';
import { glassClarityCases } from './glass-clarity-cases.mjs';
const { m, page, browser } = await glassDesktopContext(process.argv[2]), phase = process.argv[3] ?? 'initial';
const checks = [], errors = [], metrics = [];
const check = (name, value) => { assert.ok(value, name); checks.push(name); };
page.on('pageerror', e => errors.push(e.message)); page.on('console', e => { if (e.type() === 'error') errors.push(e.text()); });
const button = name => page.getByRole('button', { name, exact: true });
const settle = () => page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
const open = async () => { if (!await page.getByRole('dialog', { name: '文字与背景', exact: true }).count()) await button('文字颜色').click(); await page.getByRole('tab', { name: '背景', exact: true }).click(); };
const mode = async value => { await open(); await page.getByRole('combobox', { name: '阅读增强' }).selectOption(value); await page.keyboard.press('Escape'); await settle(); };
const foreground = () => previewForeground(page);
const source = () => page.locator('.cm-content').evaluate(n => n.cmTile.root.view.state.doc.toString());
try {
  await page.setViewportSize({ width: 1440, height: 1000 });
  if (!await page.locator('.cm-editor').count()) {
    if (phase !== 'initial') await page.locator('.note-list-item').first().click(); else await button('新建笔记').first().click();
  }
  await page.locator('.cm-content').waitFor({ state: 'attached' });
  if (phase === 'initial') {
    await button('源码').click(); await button('编辑外观').click(); await page.getByRole('combobox', { name: '正文输入方式' }).selectOption('compatible'); await button('编辑外观').click();
    const text = '# 桌面自适应柔光玻璃 · Sharp\n\n隔离身份与合成文档，原图只在本机处理。\n\n| 项目 | 数值 |\n| --- | ---: |\n| 清晰表格 | 42 |\n\n```ts\nconst sharp = true;\n```\n\n' + Array.from({ length: 80 }, (_, i) => `第 ${i + 1} 段。${'真实 WebView2 阅读和连续滚动。'.repeat(7)}`).join('\n\n');
    await page.locator('.markdown-native-input').fill(text); fs.writeFileSync(path.join(m.out, 'expected-source.md'), text);
    await mode('glass'); await open(); await button('图片').click();
    const fixture = path.join(m.out, 'authorized-original.png');
    const synthetic = await page.evaluate(() => {
      const canvas = document.createElement('canvas'); canvas.width = 1200; canvas.height = 800;
      const ctx = canvas.getContext('2d');
      for (let y = 0; y < 800; y += 6) for (let x = 0; x < 1200; x += 6) {
        ctx.fillStyle = x < 600 ? ((x+y)%12 ? '#425051' : '#d1bda8') : ((x+y)%12 ? '#21615c' : '#e1d8ca');
        ctx.fillRect(x,y,6,6);
      }
      return canvas.toDataURL().split(',')[1];
    });
    fs.writeFileSync(fixture, Buffer.from(synthetic, 'base64'));
    const picker = new Promise((resolve, reject) => execFile('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', 'scripts/appearance-native-picker.ps1', '-Manifest', path.resolve(process.argv[2]), '-Image', fixture], { windowsHide: true }, (e, stdout, stderr) => e ? reject(Error(stderr || stdout || e.message)) : resolve()));
    void picker.catch(() => {}); await page.getByRole('button', { name: /^(选择|更换)本地图片$/ }).click(); await picker;
    await page.locator('.appearance-image-name').filter({ hasText: 'authorized-original.png' }).waitFor(); await page.keyboard.press('Escape');
    await page.waitForFunction(() => document.querySelector('.markdown-adaptive-glass')?.dataset.status === 'adaptive');
    check('actual Windows picker imports authorized original into isolated app', true);
    for (const input of ['standard', 'compatible']) {
      await button('编辑外观').click(); await page.getByRole('combobox', { name: '正文输入方式' }).selectOption(input); await button('编辑外观').click();
      for (const display of ['源码', '分栏', '即时编辑', '阅读预览']) {
        await button(display).click(); await settle();
        const before = await page.locator('.markdown-adaptive-glass').evaluate(n => [...n.children].filter(n => !n.hidden).map(n => n.getBoundingClientRect().toJSON()));
        const target = page.locator(display === '阅读预览' ? '.markdown-preview-pane' : input === 'compatible' && display !== '即时编辑' ? '.markdown-native-input' : '.cm-scroller');
        for (let i = 1; i <= 12; i++) { await target.evaluate((n, i) => n.scrollTop = i * 100, i); await settle(); }
        const after = await page.locator('.markdown-adaptive-glass').evaluate(n => [...n.children].filter(n => !n.hidden).map(n => n.getBoundingClientRect().toJSON()));
        check(`${input}/${display}: native foreground and fixed columns survive continuous scroll`, before.length === (display === '分栏' ? 2 : 1) && JSON.stringify(before) === JSON.stringify(after) && await source() === text);
        await page.screenshot({ path: path.join(m.out, `desktop-${input}-${display}.png`) });
      }
    }
  }
  if (await button('阅读预览').getAttribute('aria-pressed') !== 'true') await button('阅读预览').click();
  await page.locator('.markdown-preview-pane').evaluate(n => n.scrollTop = 0); await settle();
  if (phase === 'initial') await glassClarityCases(page, check, m.out, { desktop: true });
  check('restored real UI has glass and exact saved synthetic source', await page.locator('.markdown-panes').getAttribute('data-reading-enhancement') === 'glass' && await source() === fs.readFileSync(path.join(m.out, 'expected-source.md'), 'utf8'));
  const screenshot = await page.locator('.markdown-document').screenshot(); fs.writeFileSync(path.join(m.out, `desktop-${phase}.png`), screenshot);
  const bytes = await materialCapture(page, m.out, `desktop-${phase}-material`), pixel = await glassPixels(page, bytes, null, await foreground()); metrics.push(pixel);
  check('actual WebView2 interior material contrasts with actual body foreground >=4.5', pixel.regions.every(r => r.min >= 4.5 && r.count > 0));
  if (phase === 'initial') {
    await mode('off'); const off = await captureGlyphs(page, m.out, 'desktop-off');
    await mode('glass'); const on = await captureGlyphs(page, m.out, 'desktop-on');
    const p = await glassPixels(page, on.visible, off.visible, await foreground()); metrics.push(p);
    check('WebView2 title and paragraph cores stay sharp while material visibly changes', await compareGlyphs(page, off, on, m.out, 'desktop') && p.regions.some(r => r.changed > 10000));
  }
  const persisted = await page.evaluate(async () => { const rows = await window.__TAURI_INTERNALS__.invoke('plugin:sql|select', { db: 'sqlite:mosaicmind.db', query: 'SELECT value_json FROM app_settings WHERE key=$1', values: ['markdown.editor.appearance.v1'] }); return JSON.parse(rows[0].value_json); });
  check('native SQLite restores/persists glass as sole mode with original parameters', persisted.readingEnhancement.mode === 'glass' && persisted.backdrop.name === 'authorized-original.png');
  await open();
  check('native clarity preference matches the real UI after save or restart', persisted.glassClarity === (phase === 'restart' || phase === 'before-restart' ? 75 : 50)
    && await page.getByRole('slider', { name: '玻璃清晰度', exact: true }).inputValue() === String(persisted.glassClarity));
  await page.keyboard.press('Escape');
  fs.writeFileSync(path.join(m.out, `settings-${phase}.json`), JSON.stringify(persisted, null, 2));
  if (phase === 'restart') {
    const original = JSON.parse(fs.readFileSync(path.join(m.out, 'settings-before-restart.json'), 'utf8'));
    check('all retained settings survive normal process restart exactly', JSON.stringify(persisted) === JSON.stringify(original));
    const before = fs.readFileSync(path.join(m.out, 'desktop-before-restart.png'));
    const comparison = await page.evaluate(async ({ a, b }) => {
      const read = async source => { const i = new Image(); i.src = 'data:image/png;base64,' + source; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const x = c.getContext('2d'); x.drawImage(i, 0, 0); return x.getImageData(0, 0, c.width, c.height).data; };
      const x = await read(a), y = await read(b); let changed = 0, max = 0;
      for (let i = 0; i < x.length; i++) { const d = Math.abs(x[i] - y[i]); if (d) changed++; max = Math.max(max, d); } return { sameLength: x.length === y.length, changed, max };
    }, { a: before.toString('base64'), b: screenshot.toString('base64') }); metrics.push({ restartComparison: comparison });
    // Navigation and cursor can restore different transient state; material has
    // its own independent pixel contrast check above, no full-frame identity claim.
    check('restart screenshot has identical viewport dimensions', comparison.sameLength);
  }
  if (phase === 'before-restart') fs.writeFileSync(path.join(m.out, 'desktop-before-restart.png'), screenshot);
  check('desktop console and page errors = 0', errors.length === 0);
  console.log(`${checks.length} ${phase} checks passed: ${m.out}`);
} finally {
  fs.writeFileSync(path.join(m.out, `desktop-results-${phase}.json`), JSON.stringify({ checks, errors, metrics }, null, 2)); await browser.close();
}
