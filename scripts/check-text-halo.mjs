import { disableAppearanceAutoColor } from './disable-appearance-auto-color.mjs';
import assert from 'node:assert/strict';

// Both runners use an isolated identity and synthetic documents.
export async function checkTextHalo(page, check, screenshot, { desktop = false, artifact } = {}) {
  const open = async () => {
    if (!await page.getByRole('dialog', { name: '文字与背景', exact: true }).count()) await page.getByRole('button', { name: '文字颜色', exact: true }).click();
    await page.getByRole('tab', { name: '背景', exact: true }).click();
  };
  const tone = async value => { await open(); await page.getByRole('combobox', { name: '阅读增强', exact: true }).selectOption(value === 'off' ? 'off' : 'halo'); if (value !== 'off') await page.getByRole('combobox', { name: '柔光色调', exact: true }).selectOption(value); };
  const slider = async (name, value, min = 0) => {
    await page.getByRole('slider', { name, exact: true }).focus(); await page.keyboard.press('Home');
    for (let i = min; i < value; i++) await page.keyboard.press('ArrowRight');
  };
  const difference = (a, b) => page.evaluate(async ([before, after]) => {
    const read = async value => {
      const image = new Image(); image.src = 'data:image/png;base64,' + value; await image.decode();
      const canvas = document.createElement('canvas'); canvas.width = image.width; canvas.height = image.height;
      const ctx = canvas.getContext('2d'); ctx.drawImage(image, 0, 0); return ctx.getImageData(0, 0, image.width, image.height).data;
    };
    const a = await read(before), b = await read(after); let max = 0, changed = 0;
    for (let i = 0; i < a.length; i += 4) {
      const delta = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2]));
      max = Math.max(max, delta); if (delta) changed++;
    }
    return { max, changed, pixels: a.length / 4 };
  }, [a.toString('base64'), b.toString('base64')]);
  const capture = async name => {
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const p = await page.locator('.markdown-panes').boundingBox();
    const pixels = { edge: await page.screenshot({ clip: { x: p.x + 2, y: p.y + 2, width: 6, height: 6 } }),
      text: await page.screenshot({ clip: { x: p.x + 24, y: p.y + 4, width: p.width - 48, height: Math.min(280, p.height - 8) } }) };
    if (artifact && name) for (const [part, buffer] of Object.entries(pixels)) artifact(name + '-' + part, buffer);
    return pixels;
  };
  await page.getByRole('button', { name: '源码', exact: true }).click();
  await page.getByRole('button', { name: '编辑外观', exact: true }).click();
  await page.getByRole('combobox', { name: '编辑字号', exact: true }).selectOption('28');
  await page.getByRole('button', { name: '编辑外观', exact: true }).click();
  const original = await page.locator('.cm-content').evaluate(n => {
    window.haloView = n.cmTile.root.view;
    return { source: window.haloView.state.doc.toString(), selection: window.haloView.state.selection.toJSON() };
  });
  await open();
  await disableAppearanceAutoColor(page);
  const advanced = page.locator('.appearance-advanced').filter({ has: page.getByText('更多调节', { exact: true }) });
  if (!await advanced.evaluate(n => n.open)) await page.locator('summary').filter({ hasText: '更多调节' }).click();
  await page.getByRole('combobox', { name: '正文色调', exact: true }).selectOption('dark');
  await page.keyboard.press('Escape');
  for (const input of ['standard', 'compatible']) {
    await page.getByRole('button', { name: '编辑外观', exact: true }).click();
    await page.getByRole('combobox', { name: '正文输入方式', exact: true }).selectOption(input);
    await page.getByRole('button', { name: '编辑外观', exact: true }).click();
    for (const mode of ['源码', '即时编辑', '分栏', '阅读预览']) {
      await page.getByRole('button', { name: mode, exact: true }).click();
      await page.evaluate(() => document.querySelectorAll('.cm-scroller,.markdown-native-input,.markdown-preview-pane').forEach(n => { n.scrollTop = 0; }));
      await tone('off'); await page.keyboard.press('Escape'); const before = await capture(`${input}-${mode}-off`);
      if (input === 'standard' && mode === '阅读预览') await screenshot('text-halo-before');
      await tone('light'); await slider('柔光范围', 8, 1); await slider('柔光浓度', 85); await page.keyboard.press('Escape');
      const after = await capture();
      const visible = await difference(before.text, after.text);
      check(`${input} ${mode}: halo visibly changes text surroundings while outer image stays identical`, visible.max > 5 && visible.changed > 20 && before.edge.equals(after.edge));
      const target = page.locator(mode === '阅读预览' ? '.markdown-preview-body p' : input === 'compatible' ? '.markdown-native-input' : '.cm-content').first();
      check(`${input} ${mode}: sharp foreground has no filter, opacity or layout change`, await target.evaluate(n => {
        const css = getComputedStyle(n); return css.filter === 'none' && css.opacity === '1' && css.textShadow !== 'none' && css.color === 'rgb(29, 41, 39)';
      }));
      if (input === 'standard' && mode === '阅读预览') {
        const cores = await page.evaluate(async ({ before, after }) => {
          const read = async value => {
            const image = new Image(); image.src = 'data:image/png;base64,' + value; await image.decode();
            const canvas = document.createElement('canvas'); canvas.width = image.width; canvas.height = image.height;
            const ctx = canvas.getContext('2d'); ctx.drawImage(image, 0, 0);
            return { data: ctx.getImageData(0, 0, image.width, image.height).data, width: image.width, height: image.height };
          };
          const a = await read(before), b = await read(after); let count = 0, changed = 0;
          const opaque = index => a.data[index] === 29 && a.data[index + 1] === 41 && a.data[index + 2] === 39;
          // A 3x3 opaque neighbourhood identifies actual interiors. A single RGB
          // match can also be a rounded antialias edge in the GPU WebView renderer.
          for (let y = 1; y < a.height - 1; y++) for (let x = 1; x < a.width - 1; x++) {
            const i = (y * a.width + x) * 4;
            if ([-1, 0, 1].every(dy => [-1, 0, 1].every(dx => opaque(i + (dy * a.width + dx) * 4)))) {
              count++; if (b.data[i] !== 29 || b.data[i + 1] !== 41 || b.data[i + 2] !== 39) changed++;
            }
          }
          return { count, changed };
        }, { before: before.text.toString('base64'), after: after.text.toString('base64') });
        check(`halo leaves opaque glyph interiors unchanged (${cores.count} pixels, ${cores.changed} changed)`, cores.count > 5 && cores.changed === 0);
        await tone('light'); await slider('柔光范围', 1, 1); await page.keyboard.press('Escape');
        const small = await capture();
        check('radius changes actual halo pixels without changing outer image', !small.text.equals(after.text) && small.edge.equals(after.edge));
        await tone('light'); await slider('柔光范围', 8, 1); await page.keyboard.press('Escape');
      }
      await screenshot(`text-halo-${input}-${mode}`);
      await tone('dark'); await page.keyboard.press('Escape'); const dark = await capture();
      check(`${input} ${mode}: dark halo changes surroundings and preserves outer image`, !dark.text.equals(after.text) && before.edge.equals(dark.edge));
      await tone('light'); await slider('柔光浓度', 0); await page.keyboard.press('Escape'); const zero = await capture(`${input}-${mode}-zero`);
      const delta = await difference(before.text, zero.text);
      const disabled = await target.evaluate(n => getComputedStyle(n).textShadow === 'none');
      // Native GPU rasterization can round <=0.1% of antialias edge pixels by
      // one 8-bit level; the headless reference retains an exact comparison.
      const restored = desktop ? delta.max <= 1 && delta.changed <= Math.ceil(delta.pixels / 1000) : before.text.equals(zero.text);
      check(`${input} ${mode}: zero strength disables shadow and restores pixels (max ${delta.max}/255, ${delta.changed}/${delta.pixels} changed)`, disabled && restored && before.edge.equals(zero.edge));
    }
  }
  await open();
  if (!await page.getByRole('combobox', { name: '正文色调', exact: true }).isVisible()) await page.locator('summary').filter({ hasText: '更多调节' }).click();
  await page.getByRole('combobox', { name: '正文色调', exact: true }).selectOption('auto');
  await tone('auto'); await slider('柔光浓度', 75); await slider('柔光范围', 6, 1);
  await page.keyboard.press('Escape');
  check('halo is exclusive with the plate', await page.locator('.markdown-panes').evaluate(n => !n.hasAttribute('data-reading-plate') && n.hasAttribute('data-text-halo')));
  if (!desktop) {
    for (const theme of ['light', 'dark']) {
      await page.evaluate(theme => document.documentElement.dataset.theme = theme, theme);
      const expected = theme === 'light' ? '#f5f7f6' : '#182322';
      check('auto halo follows theme without a reading plate: ' + theme, await page.locator('.markdown-preview-body p').first().evaluate((n, expected) => getComputedStyle(n).getPropertyValue('--halo-bg').trim() === expected && getComputedStyle(n).textShadow !== 'none', expected));
    }
    await page.evaluate(() => document.documentElement.dataset.theme = 'light');
    for (const width of [375, 560, 1280]) {
      await page.setViewportSize({ width, height: 850 }); await open();
      await page.getByRole('combobox', { name: '柔光色调', exact: true }).scrollIntoViewIfNeeded();
      const box = await page.getByRole('dialog', { name: '文字与背景', exact: true }).boundingBox();
      check('halo controls fit ' + width + 'px', box.x >= 0 && box.x + box.width <= width && box.y >= 0 && box.y + box.height <= 850);
      await screenshot('text-halo-controls-' + width); await page.keyboard.press('Escape');
    }
    const response = await page.evaluate(async () => {
      const mcp = window.editorAcceptance.mcp;
      const call = async (id, arguments_) => (await mcp.handle({ jsonrpc: '2.0', id, method: 'tools/call', params: { name: 'markdown_text_halo_v1', arguments: arguments_ } })).result.structuredContent;
      const snapshot = (await call(301, { action: 'get' })).snapshot;
      const args = { action: 'change', operationId: crypto.randomUUID(), sessionId: snapshot.sessionId, expectedVersion: snapshot.version, patch: { tone: 'light', radius: 9, opacity: 65 } };
      const result = await call(302, args); return { result, repeated: await call(303, args) };
    });
    check('MCP halo applies with the original idempotent receipt', response.result.state === 'applied' && JSON.stringify(response.result) === JSON.stringify(response.repeated));
    await open();
    check('MCP and UI show the same halo settings', await page.getByRole('combobox', { name: '柔光色调', exact: true }).inputValue() === 'light' && await page.getByRole('slider', { name: '柔光范围', exact: true }).inputValue() === '9' && await page.getByRole('slider', { name: '柔光浓度', exact: true }).inputValue() === '65');
    await page.keyboard.press('Escape');
    await page.emulateMedia({ forcedColors: 'active' });
    check('high contrast mode suppresses decorative halo', await page.locator('.markdown-preview-body p').first().evaluate(n => getComputedStyle(n).textShadow === 'none'));
    await page.emulateMedia({ forcedColors: 'none' });
  }
  await tone('light'); await slider('柔光范围', 6, 1); await slider('柔光浓度', 75); await page.keyboard.press('Escape');
  await screenshot('text-halo-final');
  check('halo keeps exact source, editor instance and selection', await page.locator('.cm-content').evaluate((n, original) => {
    const view = n.cmTile.root.view;
    return view === window.haloView && view.state.doc.toString() === original.source && JSON.stringify(view.state.selection.toJSON()) === JSON.stringify(original.selection);
  }, original));
  assert.ok(await page.getByRole('button', { name: '文字颜色', exact: true }).isEnabled());
}
