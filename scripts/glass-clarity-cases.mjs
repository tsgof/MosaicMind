import fs from 'node:fs';
import path from 'node:path';
import { captureGlyphs, compareGlyphs, previewForeground } from './glass-glyphs.mjs';
import { glassPixels, materialCapture } from './glass-pixels.mjs';

// Only the existing isolated, synthetic Cherry/desktop harness calls this.
export async function glassClarityCases(page, check, out, { desktop = false } = {}) {
  const button = name => page.getByRole('button', { name, exact: true });
  const settle = () => page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
  const open = async () => { if (!await page.getByRole('dialog', { name: '文字与背景', exact: true }).count()) await button('文字颜色').click(); await page.getByRole('tab', { name: '背景', exact: true }).click(); };
  const slider = () => page.getByRole('slider', { name: '玻璃清晰度', exact: true });
  const clarity = async key => { await open(); await slider().focus(); await slider().press(key); await page.keyboard.press('Escape'); await settle(); };
  const foreground = () => previewForeground(page);

  await open(); check('glass clarity defaults to the existing automatic baseline', await slider().inputValue() === '50'); await page.keyboard.press('Escape');
  if (process.argv.includes('--clarity-negative-control')) await page.addStyleTag({ content: '.markdown-adaptive-glass > span{backdrop-filter:blur(24px)!important}' });
  await clarity('Home');
  const soft = await captureGlyphs(page, out, 'clarity-soft'), softMaterial = await materialCapture(page, out, 'clarity-soft-material');
  const softPixels = await glassPixels(page, softMaterial, null, await foreground());
  await clarity('End');
  const sharp = await captureGlyphs(page, out, 'clarity-sharp'), sharpMaterial = await materialCapture(page, out, 'clarity-sharp-material');
  const sharpPixels = await glassPixels(page, sharpMaterial, null, await foreground());
  const materialDifference = await glassPixels(page, sharpMaterial, softMaterial, await foreground());
  fs.writeFileSync(path.join(out, 'clarity-pixels.json'), JSON.stringify({ soft: softPixels, sharp: sharpPixels, materialDifference }, null, 2));
  check('keyboard clarity extremes visibly change background detail pixels', sharpPixels.regions.length > 0 && sharpPixels.regions.every((r, i) => r.energy > softPixels.regions[i].energy + .05));
  check('clarity extremes retain contrast and perfectly sharp opaque foreground cores', [...softPixels.regions, ...sharpPixels.regions].every(r => r.count > 0 && r.min >= 4.5) && await compareGlyphs(page, soft, sharp, out, 'clarity'));
  // WebView2 may round isolated image channels by one sRGB step when recompositing.
  const unchangedOutside = materialDifference.outsideChanged === 0 || (desktop && materialDifference.outsideMax === 1 &&
    materialDifference.outsideChanged <= materialDifference.outside * .0025);
  check('clarity changes leave background outside rounded columns untouched', materialDifference.outside > 1000 && unchangedOutside);
  await open(); await button('恢复自动清晰度').click(); check('restore automatic resets the real slider to 50', await slider().inputValue() === '50'); await page.keyboard.press('Escape');
  fs.writeFileSync(path.join(out, 'clarity-pixels.json'), JSON.stringify({ soft: softPixels, sharp: sharpPixels, materialDifference }, null, 2));
  if (desktop) return;
  const result = await page.evaluate(async () => {
    const a = window.editorAcceptance;
    const call = async args => (await a.mcp.handle({ jsonrpc: '2.0', id: crypto.randomUUID(), method: 'tools/call', params: { name: 'markdown_glass_clarity_v1', arguments: args } })).result.structuredContent;
    const get = await call({ action: 'get' }), s = get.snapshot;
    const args = { action: 'change', sessionId: s.sessionId, expectedVersion: s.version, operationId: crypto.randomUUID(), patch: { clarity: 100 } };
    const result = await call(args), repeat = await call(args);
    return { result, repeat };
  }); await settle(); await open();
  check('MCP clarity receipt, actual UI and settings agree', result.result.snapshot.value.clarity === 100 && JSON.stringify(result.result) === JSON.stringify(result.repeat) && await slider().inputValue() === '100');
  await page.screenshot({ path: path.join(out, 'clarity-controls.png') });
  await button('恢复自动清晰度').click(); await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 560, height: 700 }); await open();
  check('clarity slider stays keyboard-accessible within a small window', await slider().evaluate(n => { const r = n.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth; }));
  await page.screenshot({ path: path.join(out, 'clarity-controls-narrow.png') }); await page.keyboard.press('Escape'); await page.setViewportSize({ width: 1440, height: 1000 });
  // No-image state is explicit; retained clarity cannot affect an opaque fallback.
  const backdrop = await page.evaluate(async () => { const s = window.editorAcceptance.settings, b = s.getState().value.backdrop; await s.getState().change({ backdrop: { ...b, kind: 'none' } }); return b; });
  await open(); check('without image the clarity slider is explicitly disabled', await slider().isDisabled()); await page.keyboard.press('Escape');
  await page.evaluate(async backdrop => { const s = window.editorAcceptance.settings; await s.getState().change({ backdrop }); }, backdrop);
  await page.waitForFunction(() => document.querySelector('.markdown-adaptive-glass')?.dataset.status === 'adaptive');
  fs.writeFileSync(path.join(out, 'clarity-pixels.json'), JSON.stringify({ soft: softPixels, sharp: sharpPixels, materialDifference }, null, 2));
}
