import { openPageEditorOptions } from './page-appearance-controls.mjs';
import { openPageAppearance } from './page-appearance-controls.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { glassPixels, materialCapture } from './glass-pixels.mjs';
import { captureGlyphs, compareGlyphs, previewForeground } from './glass-glyphs.mjs';
import { checkGlassMapping } from './glass-mapping-pixels.mjs';

export async function checkAdaptiveGlass(page, check, out, { negative = false, quick = false } = {}) {
  const button = name => page.getByRole('button', { name, exact: true });
  const open = () => openPageAppearance(page);
  const mode = async value => { await open(); await page.getByRole('combobox', { name: '阅读增强', exact: true }).selectOption(value); await page.keyboard.press('Escape'); await settle(); };
  const settle = async () => { await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))); };
  const waitMaterial = async () => { await page.waitForFunction(() => document.querySelector('.markdown-adaptive-glass')?.dataset.status === 'adaptive'); await settle(); };
  const shot = async name => { await page.locator('.markdown-preview-pane').evaluate(n => n.blur()); await settle(); const b = await page.locator('.markdown-document').screenshot(); fs.writeFileSync(path.join(out, name + '.png'), b); return b; };
  const upload = async (name, buffer) => { await open(); await button('图片').click(); await page.getByLabel('上传背景图片', { exact: true }).setInputFiles({ name: name + '.png', mimeType: 'image/png', buffer });
    await page.locator('.appearance-image-name').filter({ hasText: name + '.png' }).waitFor(); await page.keyboard.press('Escape'); await waitMaterial(); };
  const metrics = [];
  const actualForeground = () => previewForeground(page);
  await button('源码').click(); await openPageEditorOptions(page); await page.getByRole('combobox', { name: '正文输入方式' }).selectOption('compatible'); await button('页面与阅读').click();
  const source = '# 自适应柔光玻璃 · Sharp 清晰\n\n这是合成文档，用于核对正文、标题、表格和代码，背景材质只在正文列绘制。\n\n| 项目 | 数值 |\n| --- | ---: |\n| 玻璃 | 42 |\n\n```ts\nconst sharp = true;\n```\n\n' + Array.from({ length: 90 }, (_, i) => `第 ${i + 1} 段：正文不进入滤镜。${'连续滚动和长段落。'.repeat(8)}`).join('\n\n');
  await page.locator('.markdown-native-input').fill(source);
  const original = await page.locator('.cm-content').evaluate(n => { const v = n.cmTile.root.view; window.glassView = v; return { source: v.state.doc.toString(), selection: v.state.selection.toJSON() }; });
  await mode('glass');
  if (process.argv.includes('--layout-negative-control')) await page.addStyleTag({ content: '.markdown-adaptive-glass > span{border-radius:0!important}' });
  check('no image: explicit guidance and opaque readable material', await page.locator('.markdown-adaptive-glass').getAttribute('data-status') === 'no_image');
  await open(); check('glass remains recommended; alternatives remain grouped', await page.getByRole('combobox', { name: '阅读增强' }).evaluate(n => n.options[1].value === 'glass' && [...n.querySelector('optgroup[label="更多效果"]').children].map(option => option.value).join() === 'grain,blur,plate,halo')); await page.keyboard.press('Escape');
  const fixtures = await page.evaluate(() => {
    const result = {};
    for (const name of ['white', 'black', 'split', 'saturated', 'texture']) {
      const c = document.createElement('canvas'); c.width = 1200; c.height = 800; const x = c.getContext('2d');
      x.fillStyle = name === 'black' ? '#000' : '#fff'; x.fillRect(0, 0, 1200, 800);
      if (name === 'split') { x.fillStyle = '#000'; x.fillRect(600, 0, 600, 800); }
      if (name === 'saturated') { x.fillStyle = '#00ff40'; x.fillRect(0, 0, 600, 800); x.fillStyle = '#2400ff'; x.fillRect(600, 0, 600, 800); }
      if (name === 'texture') for (let y = 0; y < 800; y += 6) for (let a = 0; a < 1200; a += 6) { x.fillStyle = (a + y) % 12 ? '#3a533a' : '#f8d4e6'; x.fillRect(a, y, 6, 6); }
      result[name] = c.toDataURL().split(',')[1];
    }
    return result;
  });
  await upload('split', Buffer.from(fixtures.split, 'base64'));
  await button('阅读预览').click(); await page.locator('.markdown-preview-body h1').waitFor();
  // The textarea fill leaves the viewport near the end; test the visible first
  // heading and paragraph, not their DOM rectangles far above the viewport.
  await page.locator('.markdown-preview-pane').evaluate(node => { node.scrollTop = 0; }); await settle();
  if (negative) await page.addStyleTag({ content: '.markdown-adaptive-glass > span{background:transparent!important;backdrop-filter:none!important}' });
  const initial = await materialCapture(page, out, 'split-material');
  const initialMetrics = await glassPixels(page, initial, null, await actualForeground()); metrics.push({ name: 'split', ...initialMetrics });
  fs.writeFileSync(path.join(out, 'pixels.json'), JSON.stringify(metrics, null, 2));
  check('actual split background material reaches 4.5 contrast in reading column', initialMetrics.regions.every(r => r.count > 0 && r.min >= 4.5));
  await page.locator('.markdown-preview-pane').evaluate(n => n.blur());
  const damage = process.argv.includes('--glyph-negative-control') ? await page.addStyleTag({
    content: '.markdown-preview-body > h1:first-child,.markdown-preview-body > h1:first-child + p{filter:blur(1.25px)!important}',
  }) : null;
  const on = await captureGlyphs(page, out, 'split-on');
  await damage?.evaluate(n => n.remove());
  await mode('off');
  const off = await captureGlyphs(page, out, 'split-off');
  const offMaterial = await materialCapture(page, out, 'split-off-material');
  await mode('glass'); await waitMaterial();
  const pixel = await glassPixels(page, initial, offMaterial, await actualForeground()); metrics.push({ name: 'foreground', ...pixel });
  fs.writeFileSync(path.join(out, 'pixels.json'), JSON.stringify(metrics, null, 2));
  check('visible title and paragraph glyph cores stay sharp', await compareGlyphs(page, off, on, out, 'split', { requireExactHeading: true }));
  check('outside column margins remain clear', pixel.outside > 1000 && pixel.outsideChanged === 0);
  check('glass produces a visible material change', pixel.regions.some(r => r.changed > 1000));
  for (const input of ['standard', 'compatible']) {
    await openPageEditorOptions(page); await page.getByRole('combobox', { name: '正文输入方式' }).selectOption(input); await button('页面与阅读').click();
    for (const display of ['源码', '分栏', '即时编辑', '阅读预览']) {
      await button(display).click(); await settle();
      const geometry = await page.locator('.markdown-adaptive-glass').evaluate(n => {
        const panes = n.parentElement.querySelector('.markdown-panes'), root = n.parentElement.getBoundingClientRect();
        return { mode: panes.dataset.mode, regions: [...n.children].filter(n => !n.hidden).map(n => ({ name: n.dataset.region, rect: n.getBoundingClientRect().toJSON() })),
          filters: [...n.parentElement.querySelectorAll('.title-input,.cm-editor,.cm-content,.markdown-native-input,.markdown-preview-body')].every(n => getComputedStyle(n).filter === 'none'),
          titleRemoved: !n.parentElement.querySelector('.title-input'), top: root.top,
          rounded: [...n.children].filter(n => !n.hidden).every(n => parseFloat(getComputedStyle(n).borderTopLeftRadius) >= 12),
          height: root.height, width: root.width };
      });
      check(`${input}/${display}: only rounded body columns with background space above`, geometry.titleRemoved && geometry.rounded && geometry.regions.length === (display === '分栏' ? 2 : 1) && geometry.regions.every(r => r.rect.width > 20 && r.rect.height > 20 && r.rect.height <= geometry.height && r.rect.top - geometry.top >= 24) && geometry.filters);
      const before = JSON.stringify(geometry.regions);
      await page.locator(display === '阅读预览' ? '.markdown-preview-pane' : input === 'compatible' && display !== '即时编辑' ? '.markdown-native-input' : '.cm-scroller').evaluate(n => n.scrollTop = 420);
      await settle();
      const after = await page.locator('.markdown-adaptive-glass').evaluate(n => [...n.children].filter(n => !n.hidden).map(n => ({ name: n.dataset.region, rect: n.getBoundingClientRect().toJSON() })));
      check(`${input}/${display}: scroll keeps column geometry stable`, JSON.stringify(after) === before);
      await shot(`mode-${input}-${geometry.mode}`);
    }
  }
  check('same editor, source and original selection survive appearance/display switches', await page.locator('.cm-content').evaluate((n, o) => { const v = n.cmTile.root.view; return v === window.glassView && v.state.doc.toString() === o.source && JSON.stringify(v.state.selection.toJSON()) === JSON.stringify(o.selection); }, original));
  await button('阅读预览').click(); // toggles back to live; ensure preview explicitly below
  if (await button('阅读预览').getAttribute('aria-pressed') !== 'true') await button('阅读预览').click();
  await page.locator('.markdown-preview-pane').evaluate(n => n.scrollTop = 0);
  const backgrounds = quick ? ['texture'] : ['white', 'black', 'saturated', 'texture', 'original', 'low-exposure', 'high-exposure'];
  for (const name of backgrounds) {
    let buffer;
    if (name === 'original') buffer = fs.readFileSync('C:/Users/LCX/Downloads/image-1.png');
    else if (name.endsWith('exposure')) {
      const base64 = fs.readFileSync('C:/Users/LCX/Downloads/image-1.png').toString('base64');
      const image = await page.evaluate(async ({ base64, factor }) => { const i = new Image(); i.src = 'data:image/png;base64,' + base64; await i.decode(); const c = document.createElement('canvas'); c.width = 1200; c.height = 900; const x = c.getContext('2d'); x.filter = `brightness(${factor})`; x.drawImage(i, 0, 0, 1200, 900); return c.toDataURL().split(',')[1]; }, { base64, factor: name === 'low-exposure' ? .22 : 1.65 });
      buffer = Buffer.from(image, 'base64');
    } else buffer = Buffer.from(fixtures[name], 'base64');
    await upload(name, buffer);
    for (const theme of ['light', 'dark']) {
      await page.evaluate(theme => document.documentElement.dataset.theme = theme, theme); await settle();
      const color = await actualForeground();
      const bytes = await materialCapture(page, out, `${name}-${theme}-material`), m = await glassPixels(page, bytes, null, color);
      metrics.push({ name, theme, ...m });
      check(`${name}/${theme}: rendered interior pixels contrast >=4.5`, m.regions.every(r => r.min >= 4.5));
      await shot(`${name}-${theme}`);
    }
  }
  await page.evaluate(() => document.documentElement.dataset.theme = 'light');
  await upload('texture', Buffer.from(fixtures.texture, 'base64'));
  await mode('off'); const raw = await shot('texture-off'); await mode('glass'); const smooth = await shot('texture-on');
  const smoothMetric = await glassPixels(page, smooth, raw, await actualForeground()); metrics.push({ name: 'texture-change', ...smoothMetric });
  check('texture background visibly changes inside the actual column', smoothMetric.regions.some(r => r.changed > 10000 && r.blur > 0));
  const soft = await materialCapture(page, out, 'texture-soft-material'); await mode('off');
  const sharp = await materialCapture(page, out, 'texture-sharp-material'); await mode('glass');
  const softMetrics = await glassPixels(page, soft), sharpMetrics = await glassPixels(page, sharp);
  metrics.push({ name: 'background-only-softening', soft: softMetrics, sharp: sharpMetrics });
  check('background-only actual pixels show strong detail softening', softMetrics.regions.every((r, i) => r.energy < sharpMetrics.regions[i].energy * .5));
  if (!quick) await upload('mapping-original', fs.readFileSync('C:/Users/LCX/Downloads/image-1.png'));
  for (const fit of ['cover', 'contain', 'tile']) for (const position of ['center', 'top', 'bottom', 'left', 'right']) {
    await open(); await page.getByRole('combobox', { name: '图片铺放' }).selectOption(fit); await page.getByRole('combobox', { name: '图片位置' }).selectOption(position); await page.keyboard.press('Escape'); await waitMaterial();
    const b = await materialCapture(page, out, `mapping-${fit}-${position}`), m = await glassPixels(page, b, null, await actualForeground()); metrics.push({ fit, position, ...m });
    check(`${fit}/${position}: actual material remains readable`, m.regions.every(r => r.min >= 4.5));
    if (!quick) {
      await mode('off'); const rawBackground = await materialCapture(page, out, `mapping-${fit}-${position}-raw`); await mode('glass');
      const mapping = await checkGlassMapping(page, rawBackground); metrics.push({ fit, position, mapping });
      check(`${fit}/${position}: local samples match the actual CSS background image coordinates`, mapping.every(m => m.maximumMeanChannelError < 5));
    }
  }
  let originalMaterial;
  for (const width of [480, 1200]) {
    await openPageEditorOptions(page); const slider = page.getByRole('slider', { name: '编辑宽度', exact: true }); await slider.focus(); await slider.press(width === 480 ? 'Home' : 'End'); await button('页面与阅读').click(); await settle();
    const geometry = await page.locator('.markdown-document').evaluate(n => ({
      column: n.querySelector('.markdown-preview-body').getBoundingClientRect().width,
      material: n.querySelector('[data-region="preview"]').getBoundingClientRect().toJSON(),
    }));
    originalMaterial ??= geometry.material;
    check(`${width}px reading width constrains text without moving viewport material`, Math.abs(geometry.column - width) < 2 && JSON.stringify(geometry.material) === JSON.stringify(originalMaterial));
  }
  await page.setViewportSize({ width: 560, height: 700 }); await open();
  check('narrow settings keep keyboard-accessible selection in bounds', await page.getByRole('combobox', { name: '阅读增强' }).evaluate(n => { const r = n.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth; }));
  await page.keyboard.press('Escape'); await shot('narrow'); await page.setViewportSize({ width: 1440, height: 1000 });
  await page.emulateMedia({ reducedMotion: 'reduce' }); await mode('glass'); check('reduced motion has no material transition', await page.locator('.markdown-adaptive-glass > span').first().evaluate(n => getComputedStyle(n).transitionDuration === '0s'));
  await page.emulateMedia({ forcedColors: 'active' }); check('forced colors suppress decorative material', await page.locator('.markdown-adaptive-glass').evaluate(n => getComputedStyle(n).display === 'none')); await page.emulateMedia({ forcedColors: 'none', reducedMotion: 'no-preference' });
  const mcp = await page.evaluate(async () => {
    const a = window.editorAcceptance;
    const call = async (name, args) => (await a.mcp.handle({ jsonrpc: '2.0', id: crypto.randomUUID(), method: 'tools/call', params: { name, arguments: args } })).result.structuredContent;
    const get = await call('markdown_reading_enhancement_v3', { action: 'get' }), s = get.snapshot;
    const args = { action: 'change', sessionId: s.sessionId, expectedVersion: s.version, operationId: crypto.randomUUID(), patch: { kind: 'mode', mode: 'off' } };
    const off = await call('markdown_reading_enhancement_v3', args), repeat = await call('markdown_reading_enhancement_v3', args);
    args.operationId = crypto.randomUUID(); args.expectedVersion = off.snapshot.version; args.patch.mode = 'glass';
    const glass = await call('markdown_reading_enhancement_v3', args), old = await call('markdown_reading_enhancement_v2', { action: 'get' });
    return { off, repeat, glass, old };
  }); await waitMaterial();
  check('MCP v3, original receipt and real UI agree; old query honestly conflicts', mcp.off.state === 'applied' && JSON.stringify(mcp.off) === JSON.stringify(mcp.repeat) && mcp.glass.snapshot.value.enhancement.mode === 'glass' && mcp.old.snapshot === null && mcp.old.error.code === 'conflict' && await page.locator('.markdown-panes').getAttribute('data-reading-enhancement') === 'glass');
  fs.writeFileSync(path.join(out, 'pixels.json'), JSON.stringify(metrics, null, 2));
  await shot('final');
}
