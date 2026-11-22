import assert from 'node:assert/strict';

export async function checkWritingAssistColors(page, checks, shot) {
  const bar = page.getByRole('toolbar', { name: '空行插入' });
  const heading = bar.getByRole('button', { name: '一级标题' });
  const palette = () => heading.evaluate(node => {
    const svg = node.querySelector('svg');
    return { background: getComputedStyle(node.parentElement).backgroundColor, ink: getComputedStyle(node).color, fill: getComputedStyle(svg.querySelector('path') ?? svg).fill };
  });
  const check = (name, pass) => { assert.ok(pass, name); checks.push(name); };
  const change = patch => page.evaluate(patch => {
    const settings = window.editorAcceptance.settings.getState();
    return settings.change({ ...patch, ...(patch.backdrop ? { backdrop: { ...settings.value.backdrop, ...patch.backdrop } } : {}) });
  }, patch);
  const ratio = pair => page.evaluate(async ({ ink, background }) => {
    const { contrast } = await import('/src/editor/glass/color.ts');
    const context = document.createElement('canvas').getContext('2d');
    const rgb = color => { context.fillStyle = color; context.fillRect(0, 0, 1, 1); return [...context.getImageData(0, 0, 1, 1).data].slice(0, 3); };
    return contrast(rgb(ink), rgb(background));
  }, pair);
  if (process.argv.includes('--color-negative-control')) await page.addStyleTag({ content: `
    .cherry-writing-assist .cherry-floatmenu { background-color: rgb(255,255,255) !important; }
    .cherry-writing-assist .cherry-toolbar-button { color: rgb(52,58,64) !important; }
  ` });
  await heading.waitFor();
  const light = await palette();
  await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
  const dark = await palette();
  check(`empty-line toolbar and its SVG ink follow the light/dark theme: ${JSON.stringify({ light, dark })}`, light.ink !== dark.ink && light.background !== dark.background && dark.fill === dark.ink && await ratio(dark) >= 4.5);
  await shot('assist-dark-theme');
  await page.evaluate(() => { document.documentElement.dataset.theme = 'light'; });
  await change({ backdrop: { kind: 'color', color: '#17213a', tone: 'auto' } });
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.cherry-floatmenu')).backgroundColor === 'rgb(23, 33, 58)');
  const solid = await palette();
  check('dark document background remains readable under a light application theme', await ratio(solid) >= 4.5);
  await change({ textColor: '#f8df9c' });
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.cherry-toolbar-h1')).color === 'rgb(248, 223, 156)');
  const custom = await palette();
  check('manual text color reaches the SVG on the selected dark background', custom.ink === custom.fill && custom.background === solid.background && await ratio(custom) >= 4.5);
  const lineTint = await page.locator('.markdown-source .cm-activeLine').first().evaluate(node => {
    const context = document.createElement('canvas').getContext('2d');
    context.fillStyle = getComputedStyle(node).backgroundColor; context.fillRect(0, 0, 1, 1);
    return context.getImageData(0, 0, 1, 1).data[3];
  });
  check('active empty line tints the dark backdrop instead of painting the light shell hover', lineTint > 0 && lineTint < 40);
  check('the drawn empty-line caret uses the document ink', await page.locator('.markdown-source .cm-cursor').first().evaluate(node => getComputedStyle(node).borderLeftColor) === custom.ink);
  await page.setViewportSize({ width: 640, height: 560 });
  await shot('assist-dark-background-custom-ink');
  const visibleIcon = await heading.screenshot();
  const carriesInk = await page.evaluate(async encoded => {
    const image = new Image(); image.src = 'data:image/png;base64,' + encoded; await image.decode();
    const canvas = document.createElement('canvas'); canvas.width = image.width; canvas.height = image.height;
    const context = canvas.getContext('2d'); context.drawImage(image, 0, 0);
    const data = context.getImageData(0, 0, image.width, image.height).data;
    let close = 0;
    for (let i = 0; i < data.length; i += 4) if (Math.abs(data[i] - 248) < 30 && Math.abs(data[i + 1] - 223) < 30 && Math.abs(data[i + 2] - 156) < 30) close++;
    return close >= 4;
  }, visibleIcon.toString('base64'));
  check('the light custom ink paints actual icon pixels on the dark surface', carriesInk);
  await heading.hover();
  const hover = await heading.evaluate(n => ({ ink: getComputedStyle(n).color, background: getComputedStyle(n).backgroundColor }));
  check('hover retains readable text contrast', await ratio(hover) >= 4.5);
  await change({ textColor: '#262641' });
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.cherry-toolbar-h1')).color === 'rgb(38, 38, 65)');
  const guarded = await palette();
  check('conflicting custom dark ink keeps its color and gets a readable local surface', guarded.background !== solid.background && await ratio(guarded) >= 4.5);
  await page.mouse.move(600, 12);
  await page.locator('.cm-content').press('/');
  const slash = page.getByRole('listbox', { name: '斜杠命令' }); await slash.waitFor();
  await page.keyboard.press('ArrowDown');
  const option = await slash.getByRole('option', { selected: true }).evaluate(node => ({ ink: getComputedStyle(node).color, background: getComputedStyle(node).backgroundColor }));
  check('candidate selection has the same custom ink and readable contrast', option.ink === guarded.ink && await ratio(option) >= 4.5);
  await page.keyboard.press('Escape'); await page.keyboard.press('Control+z');
  await heading.waitFor();
  await page.setViewportSize({ width: 1200, height: 700 });
  const image = color => page.evaluate(color => {
    const canvas = document.createElement('canvas'); canvas.width = 64; canvas.height = 48;
    const context = canvas.getContext('2d'); context.fillStyle = color; context.fillRect(0, 0, 64, 48);
    return canvas.toDataURL('image/png');
  }, color);
  await change({ textColor: null, imageTheme: { enabled: true, seed: null }, backdrop: { kind: 'image', image: await image('#ab2041') } });
  await page.waitForFunction(() => !!document.documentElement.dataset.imageTheme);
  const first = await palette();
  await change({ backdrop: { image: await image('#154bd4') } });
  await page.waitForFunction(previous => getComputedStyle(document.querySelector('.cherry-floatmenu')).backgroundColor !== previous, first.background);
  const second = await palette();
  check('two images recompute the existing auto-color palette and recolor the toolbar', second.background !== first.background && second.ink !== first.ink && second.fill === second.ink && await ratio(second) >= 4.5);
  await shot('assist-image-palette');
}
