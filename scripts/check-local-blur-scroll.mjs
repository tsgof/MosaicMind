import { openPageAppearance, openPageEditorOptions } from './page-appearance-controls.mjs';
export const blurScrollFixture = '# 滚动模糊回归\n\n' + Array.from({ length: 80 }, (_, i) =>
  `第 ${i + 1} 行 · 稳定的局部模糊 / Sharp text`).join('\n\n');

// Isolated editor only; inspect animation frames as well as settled screenshots.
export async function checkLocalBlurScroll(page, check, screenshot, artifact = () => {}) {
  if (process.argv.includes('--blur-scroll-negative-control')) {
    await page.route('**/src/editor/cherry/LocalBackgroundBlur.tsx', async route => {
      const response = await route.fetch(), original = await response.text();
      const marker = 'frame = requestAnimationFrame(';
      check('negative control intercepts the real scroll scheduler', original.includes(marker));
      await route.fulfill({ response, body: original.replace(marker,
        'frame = ((callback) => setTimeout(() => requestAnimationFrame(callback), 60))(') });
    });
    await page.reload();
    await page.getByRole('textbox', { name: '笔记正文' }).waitFor();
  }
  await page.getByRole('button', { name: '源码', exact: true }).click();
  await openPageEditorOptions(page);
  await page.getByRole('combobox', { name: '正文输入方式', exact: true }).selectOption('compatible');
  await page.getByRole('button', { name: '页面与阅读', exact: true }).click();
  await page.locator('.markdown-native-input').fill(blurScrollFixture);
  await page.getByRole('button', { name: '阅读预览', exact: true }).click();
  await openPageAppearance(page);
  await page.getByRole('combobox', { name: '阅读增强', exact: true }).selectOption('blur');
  await page.getByRole('button', { name: '图片', exact: true }).click();
  const bitmap = await page.evaluate(() => {
    const c = document.createElement('canvas'); c.width = 1200; c.height = 800;
    const x = c.getContext('2d');
    for (let y = 0; y < 800; y += 4) for (let a = 0; a < 1200; a += 4) {
      x.fillStyle = ((a + y) / 4) % 2 ? '#dfdfc6' : '#7a9b92'; x.fillRect(a, y, 4, 4);
    }
    return c.toDataURL().split(',')[1];
  });
  await page.getByLabel('上传背景图片', { exact: true }).setInputFiles({
    name: 'scroll-check.png', mimeType: 'image/png', buffer: Buffer.from(bitmap, 'base64'),
  });
  await page.locator('.appearance-image-name').filter({ hasText: 'scroll-check.png' }).waitFor();
  await page.keyboard.press('Escape');
  const samples = [];
  for (const inputMode of ['compatible', 'standard']) {
    await openPageEditorOptions(page);
    await page.getByRole('combobox', { name: '正文输入方式', exact: true }).selectOption(inputMode);
    await page.getByRole('button', { name: '页面与阅读', exact: true }).click();
    for (const mode of ['阅读预览', '源码', '即时编辑', '分栏']) {
      const button = page.getByRole('button', { name: mode, exact: true });
      if (await button.getAttribute('aria-pressed') !== 'true') await button.click();
      // Focus the mode button before measurement so the editor has no blinking caret.
      await button.focus();
      await page.waitForTimeout(180);
      const result = await page.evaluate(async ({ mode, inputMode }) => {
        const layer = document.querySelector('.markdown-local-background-blur');
        const editor = document.querySelector('.markdown-source .cm-editor');
        // On foldable source the compatible textarea is an inline projection; its parent CodeMirror scroller owns document scroll.
        const fullTextarea = mode === '源码' && inputMode === 'compatible' && !editor.classList.contains('cm-native-live');
        const pane = mode === '阅读预览' || mode === '分栏' ? document.querySelector('.markdown-preview-pane')
          : editor.querySelector(fullTextarea ? '.markdown-native-input' : '.cm-scroller');
        const fingerprint = () => layer.style.maskImage + (layer.querySelector('path')?.getAttribute('d') ?? '');
        pane.scrollTop = Math.min(300, (pane.scrollHeight - pane.clientHeight) / 2);
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const frames = [];
        for (let i = 0; i < 12; i++) {
          const before = fingerprint(), top = pane.scrollTop;
          pane.scrollTop += i < 8 ? 19 : -23;
          await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
          frames.push({ top: pane.scrollTop, moved: pane.scrollTop !== top, updated: fingerprint() !== before });
        }
        return frames;
      }, { mode, inputMode });
      samples.push({ inputMode, mode, frames: result });
      artifact('blur-scroll-frames', Buffer.from(JSON.stringify(samples, null, 2)), 'json');
      check(`${inputMode} ${mode}: every moving sample updates the visible mask within two animation frames`,
        result.every(frame => frame.moved && frame.updated));
      const state = () => page.evaluate(() => {
        const layer = document.querySelector('.markdown-local-background-blur');
        const scrollers = [...document.querySelectorAll('.markdown-preview-pane, .cm-scroller, .markdown-native-input')];
        return { mask: layer.querySelector('path').getAttribute('d'), geometry: layer.getBoundingClientRect().toJSON(),
          scroll: scrollers.map(el => [el.className, el.scrollLeft, el.scrollTop, el.getBoundingClientRect().toJSON()]) };
      });
      const diagnostics = process.argv.includes('--blur-scroll-diagnostics') ? { beforeMoving: await state() } : null;
      // Default screenshot caret hiding writes inline styles in the observed panes,
      // which can schedule an extra blur draw during the comparison.
      const panes = page.locator('.markdown-panes');
      const clip = process.argv.includes('--blur-scroll-viewport-capture') ? await panes.boundingBox() : null;
      const capture = () => clip ? page.screenshot({ caret: 'initial', clip }) : panes.screenshot({ caret: 'initial' });
      const moving = await capture();
      if (diagnostics) diagnostics.afterMoving = await state();
      await page.waitForTimeout(180);
      if (diagnostics) diagnostics.beforeSettled = await state();
      const settled = await capture();
      if (diagnostics) {
        diagnostics.afterSettled = await state();
        await page.waitForTimeout(180);
        const control = await capture();
        diagnostics.afterControl = await state();
        artifact(`blur-scroll-${inputMode}-${mode}-control`, control, 'png');
        artifact(`blur-scroll-${inputMode}-${mode}-state`, Buffer.from(JSON.stringify(diagnostics)), 'json');
      }
      artifact(`blur-scroll-${inputMode}-${mode}-moving`, moving, 'png');
      artifact(`blur-scroll-${inputMode}-${mode}-settled`, settled, 'png');
      const delta = await page.evaluate(async ([a, b]) => {
        const read = async value => {
          const image = new Image(); image.src = 'data:image/png;base64,' + value; await image.decode();
          const canvas = document.createElement('canvas'); canvas.width = image.width; canvas.height = image.height;
          const context = canvas.getContext('2d'); context.drawImage(image, 0, 0);
          return context.getImageData(0, 0, canvas.width, canvas.height).data;
        };
        const x = await read(a), y = await read(b); let max = 0;
        for (let i = 0; i < x.length; i++) max = Math.max(max, Math.abs(x[i] - y[i]));
        return max;
      }, [moving.toString('base64'), settled.toString('base64')]);
      check(`${inputMode} ${mode}: scroll frame stays visually stable after settling (max channel delta ${delta})`, delta <= 1);
      await screenshot(`blur-scroll-${inputMode}-${mode}`);
    }
  }
}
