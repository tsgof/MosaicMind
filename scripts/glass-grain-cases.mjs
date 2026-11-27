import path from 'node:path';
import { openPageAppearance, openPageEditorOptions } from './page-appearance-controls.mjs';
import { materialCapture, glassPixels } from './glass-pixels.mjs';

export async function grainGlassCases(page, check, out) {
  const button = name => page.getByRole('button', { name, exact: true });
  const layer = page.locator('.markdown-adaptive-glass'), host = page.locator('.markdown-document');
  const settle = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const shot = name => host.screenshot({ path: path.join(out, name + '.png') });
  const open = () => openPageAppearance(page);
  const choose = async value => {
    await open(); await page.getByRole('combobox', { name: '阅读增强', exact: true }).selectOption(value);
    await page.keyboard.press('Escape'); await settle();
  };
  const ready = () => page.waitForFunction(() => document.querySelector('.markdown-adaptive-glass')?.dataset.status === 'adaptive');
  const content = page.locator('.cm-content'), preview = page.locator('.markdown-preview-pane');
  await button('源码').click(); await openPageEditorOptions(page);
  await page.getByRole('combobox', { name: '正文输入方式' }).selectOption('standard'); await button('页面与阅读').click();
  const fixture = '# 同一张图，两种玻璃\n\n阅读材质不参与正文、选区和撤销。\n\n' + '测试段落，用于验证滚动不重抽背景。\n\n'.repeat(75);
  await content.evaluate((node, text) => {
    const view = node.cmTile.root.view;
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text }, selection: { anchor: 3, head: 8 } });
    window.grainView = view;
  }, fixture);
  await choose('grain');
  check('no image uses opaque readable plate', await layer.getAttribute('data-status') === 'no_image' && await layer.locator('[data-region=source]').getAttribute('data-opacity') === '1');
  const image = await page.evaluate(() => {
    const c = document.createElement('canvas'); c.width = 1000; c.height = 800;
    const ctx = c.getContext('2d'), fill = ctx.createLinearGradient(0, 0, 400, 800);
    fill.addColorStop(0, '#d7e6e9'); fill.addColorStop(1, '#6995a1');
    ctx.fillStyle = fill; ctx.fillRect(0, 0, 1000, 800);
    for (let i = -1; i < 12; i++) {
      ctx.strokeStyle = i % 2 ? '#284753' : '#e8d9a9'; ctx.lineWidth = 7;
      ctx.beginPath(); ctx.moveTo(i * 100, 0); ctx.lineTo((i + 2) * 100, 810); ctx.stroke();
    }
    return c.toDataURL().split(',')[1];
  });
  await open(); await button('图片').click();
  await page.getByLabel('上传背景图片', { exact: true }).setInputFiles({ name: 'grain-fixture.png', mimeType: 'image/png', buffer: Buffer.from(image, 'base64') });
  await page.locator('.appearance-image-name').filter({ hasText: 'grain-fixture.png' }).waitFor();
  await page.keyboard.press('Escape'); await ready(); await button('分栏').click(); await settle();
  const before = await content.evaluate(n => n.cmTile.root.view.state.selection.toJSON());
  const geometry = () => layer.locator('[data-region]').evaluateAll(nodes => JSON.stringify(nodes.map(n => [n.offsetLeft, n.offsetTop, n.offsetWidth, n.offsetHeight])));
  const grainGeometry = await geometry();
  const texture = () => layer.locator('[data-region=preview] .markdown-grain-bitmap').evaluate(n => n.style.backgroundImage);
  const initial = await texture();
  check('3×3 paints a local texture without blur', initial.startsWith('url("data:image/png') && await layer.getAttribute('data-kernel') === '3' && await layer.locator('[data-region=preview]').getAttribute('data-blur') === '0');
  await shot('grain-light-3');
  await choose('glass'); await ready();
  check('A/B keeps pane geometry and does not stack effects', await geometry() === grainGeometry && await layer.locator('.markdown-grain-bitmap').count() === 0);
  await shot('glass-light');
  await choose('grain'); await ready(); check('switching back restores the same texture', await texture() === initial);
  await open();
  const slider = page.getByRole('slider', { name: '颗粒大小', exact: true });
  await slider.focus(); await slider.press('End');
  await page.waitForFunction(() => document.querySelector('.markdown-adaptive-glass')?.dataset.kernel === '15');
  check('slider maximum paints 15×15 and announces its size', await slider.inputValue() === '15'
    && await slider.getAttribute('aria-valuetext') === '15 × 15' && await texture() !== initial);
  await page.screenshot({ path: path.join(out, 'grain-slider-15.png') });
  await slider.press('Home'); await slider.press('ArrowRight');
  check('keyboard steps from 3×3 to 5×5', await slider.inputValue() === '5');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => document.querySelector('.markdown-adaptive-glass')?.dataset.kernel === '5');
  const larger = await texture(); check('5×5 changes the painted texture', larger !== initial);
  await shot('grain-light-5');
  const pixels = await glassPixels(page, await materialCapture(page, out, 'grain-material-5'));
  check('painted light material maintains 4.5:1 against default foreground', pixels.regions.length === 2 && pixels.regions.every(r => r.count > 0 && r.min >= 4.5));
  check('mode and kernel preserve source, editor and selection', await content.evaluate((node, args) => {
    const view = node.cmTile.root.view;
    return view === window.grainView && view.state.doc.toString() === args.fixture && JSON.stringify(view.state.selection.toJSON()) === JSON.stringify(args.before);
  }, { fixture, before }));
  await preview.hover(); await page.mouse.wheel(0, 700); await page.waitForFunction(() => document.querySelector('.markdown-preview-pane').scrollTop > 200);
  check('real scrolling does not change texture', await texture() === larger);
  await page.setViewportSize({ width: 650, height: 790 });
  await page.evaluate(() => document.documentElement.dataset.theme = 'dark');
  await page.emulateMedia({ reducedMotion: 'reduce' }); await settle();
  check('dark narrow window preserves texture and viewport', await texture() === larger && await host.evaluate(n => n.scrollWidth <= n.clientWidth + 1));
  await shot('grain-narrow-dark');
  await page.emulateMedia({ forcedColors: 'active' }); await layer.waitFor({ state: 'hidden' });
  check('forced colors hides paint but retains editor', await host.isVisible() && await content.isVisible());
  await shot('grain-forced-colors');
  check('mode and kernel persisted through shared settings', await page.evaluate(() => window.glassPersistence.saved?.readingEnhancement.mode === 'grain' && window.glassPersistence.saved?.grainKernel === 5));
}
