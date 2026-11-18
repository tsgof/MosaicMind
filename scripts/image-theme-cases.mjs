import { disableAppearanceAutoColor } from './disable-appearance-auto-color.mjs';
import fs from 'node:fs';
import path from 'node:path';

export async function imageThemeCases(page, check, out, negative = false) {
  const call = async (action, patch) => page.evaluate(async ({ action, patch }) => {
    const { settings, mcp } = window.editorAcceptance, s = settings.getState();
    const args = action === 'get' ? { action } : { action, operationId: crypto.randomUUID(), sessionId: s.sessionId, expectedVersion: s.version, ...(patch ? { patch } : {}) };
    const response = await mcp.handle({ jsonrpc: '2.0', id: crypto.randomUUID(), method: 'tools/call', params: { name: 'image_theme_v1', arguments: args } });
    if (!response.result || response.result.isError) throw Error(JSON.stringify(response));
    return response.result.structuredContent;
  }, { action, patch });
  const settle = async () => { await page.waitForFunction(() => document.querySelector('[data-theme-foreground]')); await page.waitForTimeout(220); };
  const shot = async name => { const b = await page.locator('.markdown-document').screenshot(); fs.writeFileSync(path.join(out, name + '.png'), b); return b; };
  const source = '# 主题配色\n\n真实文字、**强调**与[链接](https://example.com)。 !!#228844 手动颜色!!\n\n- 可见列表\n- [x] 完成任务\n\n> 引用内容\n\n---\n\n| 表格 | 值 |\n| --- | --- |\n| 内容 | 42 |\n\n```js\nconst value = "syntax"; // comment\n```';
  await page.evaluate(source => { const v = window.editorAcceptance.view(); window.__themeView = v; v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: source }, selection: { anchor: 4 } }); }, source);
  const originalAppearance = await page.evaluate(() => structuredClone(window.editorAcceptance.settings.getState().value));
  await page.evaluate(async () => {
    const c = document.createElement('canvas'); c.width = 128; c.height = 96; const p = c.getContext('2d'); p.fillStyle = '#421920'; p.fillRect(0, 0, 128, 96);
    window.__themeImage = c.toDataURL('image/png');
    const { settings } = window.editorAcceptance; await settings.getState().change({ readingEnhancement: { ...settings.getState().value.readingEnhancement, mode: 'off' },
      backdrop: { ...settings.getState().value.backdrop, kind: 'image', image: window.__themeImage, name: 'synthetic.png' } });
  });
  await settle();
  let report = await call('get');
  check('MCP exposes confirmed image fingerprint, deterministic seed and actual tokens', report.snapshot.value.computation.status === 'ready' && report.snapshot.value.computation.result.fingerprint.length === 64 && report.snapshot.value.computation.result.seed.source === 'image');
  const fingerprint = report.snapshot.value.computation.result.fingerprint;
  for (const inputMode of ['standard', 'compatible']) {
    await page.evaluate(async value => { await window.editorAcceptance.settings.getState().change({ inputMode: value }); }, inputMode);
    for (const [button, mode] of [['源码', 'source'], ['分栏', 'split'], ['即时编辑', 'live']]) {
      await page.getByRole('button', { name: button, exact: true }).click(); await settle();
      check(`${inputMode}/${mode} has live foreground bindings`, await page.locator('[data-theme-foreground]').count() > 0);
      await shot(`${inputMode}-${mode}`);
    }
    // Reading mode uses the existing application panel state.
    await page.getByRole('button', { name: '阅读预览', exact: true }).click();
    await settle(); await shot(`${inputMode}-preview`);
    check(`${inputMode}/preview includes visible painted SVG checkbox`, await page.locator('.markdown-preview-body .vector-toggle svg').first().evaluate(n => n.getBoundingClientRect().width > 0 && !!getComputedStyle(n).getPropertyValue('--accent').trim()));
    await page.getByRole('button', { name: '源码', exact: true }).click();
  }
  await page.evaluate(async () => { await window.editorAcceptance.settings.getState().change({ inputMode: 'standard' }); });
  await page.getByRole('button', { name: '分栏', exact: true }).click(); await settle();
  check('same CodeMirror instance, source and selection survive theme/mode changes', await page.evaluate(source => { const v = window.editorAcceptance.view(); return v === window.__themeView && v.state.doc.toString() === source && v.state.selection.main.anchor === 4; }, source));
  check('explicit inline color remains exact', await page.locator('.markdown-preview-body [style*="color"]').filter({ hasText: '手动颜色' }).first().evaluate(n => getComputedStyle(n).color === 'rgb(34, 136, 68)'));
  // Freeze scheduling in the isolated harness only; restore the product bindings
  // and repaint with the real H4 module while the component theme stays fixed.
  await page.evaluate(() => { window.__freezeTheme = true; window.__lastThemePaint.restore(); });
  const before = await shot('foreground-before');
  await page.evaluate(async negative => {
    const { paintForeground } = await import('/src/theme/foreground.ts');
    const { imageThemeRuntime } = await import('/src/theme/runtime.ts');
    const { acquireThumbnail } = await import('/src/editor/glass/imageSamples.ts');
    const s = window.editorAcceptance.settings, lease = acquireThumbnail(s.getState().value.backdrop.image);
    try { if (!negative) window.__manualPaint = paintForeground(document.querySelector('.markdown-document'), await lease.promise, s.getState().value, imageThemeRuntime(s).report.getState().result); }
    finally { lease.release(); }
  }, negative);
  const after = await shot('foreground-after');
  const pixels = await page.evaluate(async ({ a, b }) => {
    const read = async source => { const i = new Image(); i.src = 'data:image/png;base64,' + source; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const p = c.getContext('2d'); p.drawImage(i, 0, 0); return { data: p.getImageData(0, 0, c.width, c.height).data, width: c.width }; };
    const x = await read(a), y = await read(b), host = document.querySelector('.markdown-document').getBoundingClientRect();
    const ranges = [];
    for (const n of document.querySelectorAll('.markdown-document [data-theme-foreground],.markdown-document [data-theme-marker],.markdown-document [data-theme-border],.markdown-document .vector-toggle svg')) { const r = n.getBoundingClientRect(); ranges.push({ x: r.left - host.left - (n.hasAttribute('data-theme-marker') ? 24 : 0), y: r.top - host.top, right: r.right - host.left, bottom: r.bottom - host.top, svg: n.tagName.toLowerCase() === 'svg' }); }
    let changed = 0, background = 0, backgroundChanged = 0, svgChanged = 0;
    for (let i = 0; i < x.data.length; i += 4) {
      const px = i / 4 % x.width, py = Math.floor(i / 4 / x.width), different = [0, 1, 2].some(c => x.data[i + c] !== y.data[i + c]);
      if (different) changed++;
      if (ranges.some(r => r.svg && px >= r.x && px < r.right && py >= r.y && py < r.bottom) && different) svgChanged++;
      // Original synthetic bitmap fills the entire viewport; only compare
      // pixels that remain background in both images, outside glyph bounds.
      if (px > 65 && !ranges.some(r => px >= r.x - 2 && px < r.right + 2 && py >= r.y - 2 && py < r.bottom + 2)) { background++; if (different) backgroundChanged++; }
    }
    return { changed, background, backgroundChanged, svgChanged };
  }, { a: before.toString('base64'), b: after.toString('base64') });
  fs.writeFileSync(path.join(out, 'pixel-results.json'), JSON.stringify(pixels, null, 2));
  check('real foreground pixels change', pixels.changed > 100);
  check('visible SVG checkbox pixels change', pixels.svgChanged > 5);
  check('foreground recoloring preserves existing background RGB', pixels.background > 10000 && pixels.backgroundChanged === 0);
  await page.evaluate(() => { window.__manualPaint?.restore(); window.__freezeTheme = false; });
  await call('change', { kind: 'settings', value: { enabled: true, seed: '#2255bb' } }); await settle();
  report = await call('get'); check('explicit theme overrides the image', report.snapshot.value.computation.result.seed.seed === '#2255bb');
  await page.setViewportSize({ width: 1000, height: 800 }); await settle();
  check('viewport resize keeps full-image fingerprint and global seed', (await call('get')).snapshot.value.computation.result.fingerprint === fingerprint);
  await page.evaluate(async () => { const s = window.editorAcceptance.settings; await s.getState().change({ textColor: '#aa3399' }); }); await settle();
  check('manual default text color takes precedence', await page.locator('.cm-line').first().evaluate(n => getComputedStyle(n).color === 'rgb(170, 51, 153)'));
  await page.evaluate(async () => { const s = window.editorAcceptance.settings; await s.getState().change({ textColor: null }); });
  await call('change', { kind: 'cancel' }); check('cancel exposes real task state', (await call('get')).snapshot.value.computation.status === 'cancelled');
  await call('change', { kind: 'recompute' }); await settle();
  await page.getByRole('button', { name: '文字颜色', exact: true }).click(); await page.getByRole('tab', { name: '背景', exact: true }).click();
  check('real UI reflects MCP configuration', await page.getByRole('checkbox', { name: '使用指定主题色' }).isChecked()); await shot('controls'); await page.keyboard.press('Escape');
  await page.evaluate(() => { const input=document.querySelector('.cm-content'); input.dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true,data:'拼'})); window.__paintCountBefore=window.__themePaintCount; });
  await call('change', { kind: 'settings', value: { enabled: true, seed: '#993355' } }); await page.waitForTimeout(300);
  check('composition defers foreground DOM bindings', await page.evaluate(() => window.__themePaintCount === window.__paintCountBefore));
  await page.evaluate(() => document.querySelector('.cm-content').dispatchEvent(new CompositionEvent('compositionend',{bubbles:true,data:'拼'}))); await page.waitForTimeout(300);
  check('composition end resumes actual foreground painting', await page.evaluate(() => window.__themePaintCount > window.__paintCountBefore));
  const final = await page.evaluate(() => window.editorAcceptance.settings.getState().value);
  check('theme leaves background filters, glass and document settings unchanged', ['fit', 'position', 'blur', 'tint', 'brightness', 'saturation'].every(k => final.backdrop[k] === originalAppearance.backdrop[k]) && final.glassClarity === originalAppearance.glassClarity);
  await page.getByRole('button', { name: '阅读预览', exact: true }).click();
  const text = page.locator('.markdown-preview-body > p').first();
  const readPlate = () => text.evaluate(n => {
    const pane = n.closest('.markdown-panes'), css = getComputedStyle(n);
    return { tone: pane.dataset.readingPlate, paint: getComputedStyle(n.closest('.markdown-preview-pane')).backgroundImage,
      sharp: css.filter === 'none' && css.opacity === '1', color: css.color, bound: n.hasAttribute('data-theme-foreground') };
  });
  const openBackground = async () => {
    await page.getByRole('button', { name: '文字颜色', exact: true }).click();
    await page.getByRole('tab', { name: '背景', exact: true }).click();
  };
  const beforePlate = await page.evaluate(() => window.__themePaintCount);
  await openBackground();
  await page.getByRole('combobox', { name: '阅读增强', exact: true }).selectOption('plate');
  await page.getByRole('combobox', { name: '底板色调', exact: true }).selectOption('light');
  await page.keyboard.press('Escape');
  await page.waitForFunction(count => window.__themePaintCount > count && window.__lastPaintMaterial?.join('/') === 'plate/light'
    && document.querySelector('.markdown-preview-body > p[data-theme-foreground]'), beforePlate);
  const coloredPlate = await readPlate(); await shot('plate-auto-color');
  // The fixture paragraph is short; the right edge is unoccupied, on the
  // same uniform painted plate as the real first line, not the image margin.
  const bounds = await text.boundingBox();
  const pixel = await page.screenshot({ clip: { x: Math.floor(bounds.x + bounds.width) - 8, y: Math.floor(bounds.y + bounds.height / 2), width: 1, height: 1 } });
  const actualContrast = await page.evaluate(async ({ pixel, foreground }) => {
    const { contrast, rgb } = await import('/src/editor/glass/color.ts');
    const image = new Image(); image.src = 'data:image/png;base64,' + pixel; await image.decode();
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 1;
    const context = canvas.getContext('2d'); context.drawImage(image, 0, 0);
    const [r, g, b] = context.getImageData(0, 0, 1, 1).data;
    return { ratio: contrast(rgb(foreground, [255, 0, 255]), [r, g, b]), background: [r, g, b], foreground };
  }, { pixel: pixel.toString('base64'), foreground: coloredPlate.color });
  const material = await page.evaluate(() => ({ mode: window.__lastPaintMaterial, computation: window.__lastThemePaint?.diagnostics.filter(d => d.role === 'body') }));
  fs.writeFileSync(path.join(out, 'plate-contrast.json'), JSON.stringify({ ...actualContrast, material }, null, 2));
  check('image theme keeps actual text readable on the uniform light plate (4.5:1)', actualContrast.ratio >= 4.5);
  await openBackground(); await disableAppearanceAutoColor(page); await page.keyboard.press('Escape');
  const fixedPlate = await readPlate(); await shot('plate-fixed-color');
  check('image theme recolors real text on the same sharply rendered light plate', coloredPlate.bound && !fixedPlate.bound
    && coloredPlate.color !== fixedPlate.color && fixedPlate.color === 'rgb(29, 41, 39)'
    && coloredPlate.sharp && fixedPlate.sharp && coloredPlate.tone === 'light' && fixedPlate.tone === 'light'
    && coloredPlate.paint.includes('linear-gradient') && fixedPlate.paint === coloredPlate.paint);
}
