import path from 'node:path';

export async function checkNavigationTheme(page, check, out) {
  const rail = page.locator('.quick-navigation');
  const names = ['展开文档目录', '查看书签'];
  const button = name => rail.getByRole('button', { name, exact: true });
  const svg = name => button(name).locator('svg');
  const paint = () => rail.evaluate(node => {
    const glass = getComputedStyle(node, '::before');
    return { tint: glass.backgroundColor, blur: glass.backdropFilter, width: node.getBoundingClientRect().width };
  });
  const iconColors = () => Promise.all(names.map(name => svg(name).evaluate(node => getComputedStyle(node).stroke)));
  const update = (mode, enabled, seed = null) => page.evaluate(async ({ mode, enabled, seed }) => {
    document.documentElement.dataset.theme = mode;
    const { settings } = window.editorAcceptance;
    const s = settings.getState(), value = s.value;
    const canvas = document.createElement('canvas'); canvas.width = 128; canvas.height = 96;
    const ctx = canvas.getContext('2d'); ctx.fillStyle = '#8a4545'; ctx.fillRect(0, 0, 128, 96);
    await s.change({ imageTheme: { enabled, seed },
      backdrop: { ...value.backdrop, kind: 'image', image: canvas.toDataURL(), name: 'synthetic-rail.png', tint: 0 },
      readingEnhancement: { ...value.readingEnhancement, mode: 'plate' },
      readingPlate: { ...value.readingPlate, tone: mode === 'light' ? 'dark' : 'light' } });
  }, { mode, enabled, seed });
  await page.evaluate(async () => {
    const { imageThemeRuntime } = await import('/src/theme/runtime.ts');
    window.readRailTheme = imageThemeRuntime(window.editorAcceptance.settings).report.getState;
  });
  const ready = (mode, source, changedFrom) => page.waitForFunction(({ mode, source, changedFrom }) => {
    const report = window.readRailTheme();
    return report.status === 'ready' && report.result.mode === mode && report.result.seed.source === source &&
      document.documentElement.style.getPropertyValue('--accent') !== changedFrom && document.documentElement.hasAttribute('data-image-theme');
  }, { mode, source, changedFrom });
  const snap = label => rail.screenshot({ path: path.join(out, `${label}.png`) });
  await rail.waitFor();
  if (process.argv.includes('--rail-theme-negative-control')) await page.addStyleTag({ content: `
    :root[data-image-theme] { --quick-rail-tint: initial !important; --quick-rail-icon: initial !important; }
  ` });
  for (const mode of ['light', 'dark']) {
    await update(mode, false);
    await page.waitForFunction(() => !document.documentElement.hasAttribute('data-image-theme') && document.querySelector('.markdown-document')?.hasAttribute('data-reading-plate'));
    const baseline = await paint(), defaultIcons = await iconColors();
    await snap(`${mode}-off`);
    await update(mode, true);
    await ready(mode, 'image');
    const image = await paint(), imageIcons = await iconColors();
    const imagePixels = await snap(`${mode}-image`);
    const accent = await page.evaluate(() => document.documentElement.style.getPropertyValue('--accent'));
    const boxes = await Promise.all(names.map(name => svg(name).boundingBox()));
    const railBox = await rail.boundingBox();
    await update(mode, true, '#2255bb');
    await ready(mode, 'theme', accent);
    const manual = await paint(), manualIcons = await iconColors();
    const manualPixels = await snap(`${mode}-manual`);
    check(`${mode}: both palettes tint the compact glass even with an opposite reading plate`, baseline.tint !== image.tint && image.tint !== manual.tint);
    check(`${mode}: bookmark and outline strokes follow both palettes`, imageIcons.every((c, i) => c !== defaultIcons[i] && c !== manualIcons[i]));
    check(`${mode}: glass stays at 12%, blur 8px and width 36px`, [baseline, image, manual].every(s => s.tint.endsWith('/ 0.12)') && s.blur === 'blur(8px)' && s.width === 36));
    const changed = await page.evaluate(async ({ pngs, boxes, railBox }) => {
      const read = async png => {
        const image = new Image(); image.src = `data:image/png;base64,${png}`; await image.decode();
        const canvas = document.createElement('canvas'); canvas.width = image.width; canvas.height = image.height;
        const ctx = canvas.getContext('2d'); ctx.drawImage(image, 0, 0); return ctx;
      };
      const [a, b] = await Promise.all(pngs.map(read));
      return [...boxes.map(box => [Math.round(box.x - railBox.x), Math.round(box.y - railBox.y), 16, 16]), [4, a.canvas.height - 30, 24, 20]].map(rect => {
        const before = a.getImageData(...rect).data, after = b.getImageData(...rect).data;
        return before.reduce((count, c, i) => count + (i % 4 !== 3 && Math.abs(c - after[i]) >= (rect[2] === 16 ? 18 : 2) ? 1 : 0), 0);
      });
    }, { pngs: [imagePixels, manualPixels].map(b => b.toString('base64')), boxes, railBox });
    check(`${mode}: both glyphs and the empty glass visibly repaint`, changed.every(n => n > 20));
    for (const [name, panel, close] of [[names[0], '目录面板', '收起文档目录'], [names[1], '书签面板', '收起书签']]) {
      await button(name).focus(); await page.keyboard.press('Enter');
      await rail.getByLabel(panel, { exact: true }).waitFor();
      check(`${mode}: ${panel} stays opaque without glass`, (await paint()).blur === 'none');
      await button(close).click();
      check(`${mode}: ${panel} restores focus to its recolored entry`, await button(name).evaluate(node => node === document.activeElement));
    }
    await update(mode, false);
    await page.waitForFunction(() => !document.documentElement.hasAttribute('data-image-theme'));
    check(`${mode}: disabling restores the original glass and icon colors`, (await paint()).tint === baseline.tint && (await iconColors()).every((c, i) => c === defaultIcons[i]));
  }
  await update('dark', true, '#2255bb'); await ready('dark', 'theme');
  await page.setViewportSize({ width: 760, height: 560 });
  const narrow = button('展开文档目录');
  await narrow.waitFor();
  check('narrow rail keeps palette on its visible entry', await narrow.locator('svg').evaluate(node => getComputedStyle(node).stroke === getComputedStyle(node).color && getComputedStyle(node).color === getComputedStyle(document.documentElement).getPropertyValue('--accent').trim().replace(/^#(..)(..)(..)$/, (_, ...rgb) => `rgb(${rgb.slice(0, 3).map(x => parseInt(x, 16)).join(', ')})`)));
  await snap('narrow-dark');
  await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' });
  check('forced colors override the palette and remove glass blur and icon shadow', (await paint()).blur === 'none' &&
    await narrow.locator('svg').evaluate(node => getComputedStyle(node).filter === 'none'));
  await snap('narrow-forced-colors');
  await page.emulateMedia({ forcedColors: 'none', reducedMotion: 'reduce' });
  if (process.argv.includes('--rail-flat-theme-negative-control')) await page.addStyleTag({ content: `
    :root { --quick-rail-light-ink: initial !important; --quick-rail-dark-ink: initial !important; }
  ` });

  for (const [mode, tone, color, width] of [['dark', 'dark', '#f4f5f3', 1440], ['light', 'light', '#171d1b', 760]]) {
    await page.setViewportSize({ width, height: 760 });
    const samples = [];
    for (const seed of ['#d33524', '#2255bb']) {
      await page.evaluate(async ({ mode, tone, color, seed }) => {
        document.documentElement.dataset.theme = mode;
        const settings = window.editorAcceptance.settings.getState();
        await settings.change({ imageTheme: { enabled: true, seed },
          backdrop: { ...settings.value.backdrop, kind: 'color', color, tone, image: null },
          readingEnhancement: { ...settings.value.readingEnhancement, mode: 'off' } });
      }, { mode, tone, color, seed });
      await page.waitForFunction(({ mode, seed }) => {
        const report = window.readRailTheme();
        return report.status === 'ready' && report.result.mode === mode && report.result.seed.seed === seed;
      }, { mode, seed });
      const box = await rail.boundingBox();
      const screenshot = await page.screenshot({ path: path.join(out, `flat-${mode}-${seed.slice(1)}.png`), scale: 'css' });
      samples.push(await page.evaluate(async ({ data, box }) => {
        const image = new Image(); image.src = `data:image/png;base64,${data}`; await image.decode();
        const canvas = document.createElement('canvas'); canvas.width = image.width; canvas.height = image.height;
        const ctx = canvas.getContext('2d'); ctx.drawImage(image, 0, 0);
        const y = Math.round(box.y + box.height) - 14;
        const pixel = x => Array.from(ctx.getImageData(Math.round(x), y, 1, 1).data).slice(0, 3);
        return { rail: pixel(box.x + 29), paper: pixel(box.x + box.width + 4) };
      }, { data: screenshot.toString('base64'), box }));
    }
    const [warm, cool] = samples;
    const brightness = rgb => .2126 * rgb[0] + .7152 * rgb[1] + .0722 * rgb[2];
    const gaps = samples.map(({ rail, paper }) => (brightness(rail) - brightness(paper)) * (tone === 'light' ? 1 : -1));
    check(`${mode}: seed repaints the flat rail with subtle contrast against unchanged opposite-tone paper`,
      warm.paper.every((v, i) => v === cool.paper[i]) && warm.rail.some((v, i) => v !== cool.rail[i]) &&
      gaps.every(gap => gap >= 6 && gap <= 22));
  }
}
