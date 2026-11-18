import { disableAppearanceAutoColor } from './disable-appearance-auto-color.mjs';
import { checkAppearanceRangePointer } from './check-appearance-range-pointer.mjs';
import { checkLocalBlurScroll } from './check-local-blur-scroll.mjs';
// Shared synthetic browser/WebView2 acceptance; the desktop caller verifies identity first.
export async function checkReadingEnhancement(page, check, screenshot, { desktop = false, artifact = () => {} } = {}) {
  const open = async () => {
    if (!await page.getByRole('dialog', { name: '文字与背景', exact: true }).count()) await page.getByRole('button', { name: '文字颜色', exact: true }).click();
    await page.getByRole('tab', { name: '背景', exact: true }).click();
  };
  const mode = async value => { await open(); await page.getByRole('combobox', { name: '阅读增强', exact: true }).selectOption(value); };
  await open(); await disableAppearanceAutoColor(page); await page.keyboard.press('Escape');
  const range = async (name, value) => {
    const input = page.getByRole('slider', { name, exact: true }); await input.focus(); await page.keyboard.press('Home');
    const min = Number(await input.getAttribute('min'));
    for (let i = min; i < value; i++) await page.keyboard.press('ArrowRight');
  };
  const close = async () => { await page.keyboard.press('Escape'); await page.waitForTimeout(180); };
  const compare = async (a, b, regions) => page.evaluate(async ({ a, b, regions }) => {
    const read = async value => { const image = new Image(); image.src = 'data:image/png;base64,' + value; await image.decode();
      const c = document.createElement('canvas'); c.width = image.width; c.height = image.height; const x = c.getContext('2d'); x.drawImage(image, 0, 0);
      return { data: x.getImageData(0, 0, c.width, c.height).data, width: c.width, height: c.height }; };
    const x = await read(a), y = await read(b);
    const delta = (left, top, width, height) => {
      let max = 0, changed = 0, total = 0, beforeEnergy = 0, afterEnergy = 0;
      for (let j = Math.max(1, Math.round(top)); j < Math.min(x.height - 1, Math.round(top + height)); j++) {
        for (let i = Math.max(1, Math.round(left)); i < Math.min(x.width - 1, Math.round(left + width)); i++) {
          const k = (j * x.width + i) * 4; let d = 0;
          for (let c = 0; c < 3; c++) d = Math.max(d, Math.abs(x.data[k + c] - y.data[k + c]));
          max = Math.max(max, d); if (d) changed++; total++;
          beforeEnergy += Math.abs(x.data[k] - x.data[k + 4]); afterEnergy += Math.abs(y.data[k] - y.data[k + 4]);
        }
      }
      return { max, changed, total, beforeEnergy: beforeEnergy / total, afterEnergy: afterEnergy / total };
    };
    let core = 0, coreChanged = 0, crossCore = 0, crossChanged = 0;
    const opaque = k => x.data[k] === 29 && x.data[k + 1] === 41 && x.data[k + 2] === 39;
    for (let j = 1; j < x.height - 1; j++) for (let i = 1; i < x.width - 1; i++) {
      const k = (j * x.width + i) * 4;
      // A cardinal opaque cross also identifies stroke interiors in regular
      // weight source fonts whose strokes are thinner than a 3x3 square.
      if ([0, -4, 4, -x.width * 4, x.width * 4].every(offset => opaque(k + offset))) {
        crossCore++; if (y.data[k] !== 29 || y.data[k + 1] !== 41 || y.data[k + 2] !== 39) crossChanged++;
      }
      if ([-1, 0, 1].every(dy => [-1, 0, 1].every(dx => opaque(k + (dy * x.width + dx) * 4)))) {
        core++; if (y.data[k] !== 29 || y.data[k + 1] !== 41 || y.data[k + 2] !== 39) coreChanged++;
      }
    }
    return { all: delta(0, 0, x.width, x.height), near: regions ? delta(...regions.near) : null,
      far: regions ? delta(...regions.far) : null, edge: regions ? delta(...regions.edge) : null, core, coreChanged, crossCore, crossChanged };
  }, { a: a.toString('base64'), b: b.toString('base64'), regions });
  const capture = async name => { await page.waitForTimeout(180); const value = await page.locator('.markdown-panes').screenshot(); artifact(name, value); return value; };
  await page.getByRole('button', { name: '源码', exact: true }).click();
  await page.getByRole('button', { name: '编辑外观', exact: true }).click();
  await page.getByRole('combobox', { name: '正文输入方式', exact: true }).selectOption('compatible');
  await page.getByRole('combobox', { name: '编辑字号', exact: true }).selectOption('28');
  await page.getByRole('button', { name: '编辑外观', exact: true }).click();
  const source = '# 阅读增强 · Sharp 文字\n\n文字附近的图片细节应柔和，文字本身保持清晰。\n\n短行 / Short line\n\n' + Array.from({ length: 65 }, (_, i) => `第 ${i + 1} 段：合成文档验证局部背景模糊、互斥模式与滚动后的清晰边缘。`).join('\n\n');
  await page.locator('.markdown-native-input').fill(source);
  // The preceding appearance suite may leave a custom default text color.
  // Glyph pixel comparisons below deliberately use the explicit dark tone.
  await open(); await page.getByRole('tab', { name: '文字', exact: true }).click();
  await page.getByRole('button', { name: '默认颜色', exact: true }).click(); await close();
  const original = await page.locator('.cm-content').evaluate(n => {
    window.readingEnhancementView = n.cmTile.root.view; return { source: window.readingEnhancementView.state.doc.toString(), selection: window.readingEnhancementView.state.selection.toJSON() };
  });
  await mode('blur');
  await checkAppearanceRangePointer(page, check, screenshot);
  await page.getByRole('button', { name: '跟随主题', exact: true }).click();
  check('blur without an image gives explicit guidance', await page.getByText('选择背景图片后生效', { exact: true }).isVisible());
  await page.getByRole('button', { name: '图片', exact: true }).click();
  const bitmap = await page.evaluate(() => {
    const c = document.createElement('canvas'); c.width = 1200; c.height = 800; const x = c.getContext('2d');
    for (let y = 0; y < 800; y += 4) for (let a = 0; a < 1200; a += 4) {
      x.fillStyle = ((a + y) / 4) % 2 ? '#dfdfc6' : '#7a9b92'; x.fillRect(a, y, 4, 4);
    } return c.toDataURL().split(',')[1];
  });
  await page.getByLabel('上传背景图片', { exact: true }).setInputFiles({ name: '阅读增强合成细节.png', mimeType: 'image/png', buffer: Buffer.from(bitmap, 'base64') });
  await page.locator('.appearance-image-name').filter({ hasText: '阅读增强合成细节.png' }).waitFor();
  await range('模糊强度', 12); await range('扩散范围', 14);
  await page.locator('summary').filter({ hasText: '更多调节' }).click();
  await page.getByRole('combobox', { name: '正文色调', exact: true }).selectOption('dark');
  await range('饱和度', 100); await range('亮度', 100); await close();
  await page.getByRole('button', { name: '阅读预览', exact: true }).click();
  await page.locator('.markdown-preview-body h1').waitFor();
  await page.locator('.markdown-preview-pane').evaluate(n => n.scrollTop = 0);
  const regions = await page.locator('.markdown-panes').evaluate(n => {
    const pane = n.getBoundingClientRect(), p = n.querySelector('.markdown-preview-body p'), r = document.createRange(); r.selectNodeContents(p);
    const line = r.getClientRects()[0];
    r.selectNodeContents(n.querySelectorAll('.markdown-preview-body p')[1]); const short = r.getClientRects()[0];
    return { near: [line.left - pane.left + 8, line.top - pane.top - 5, Math.min(220, line.width - 16), 3],
      far: [pane.width - 40, short.top - pane.top + 5, 8, 10], edge: [2, 80, 4, 100] };
  });
  artifact('regions', Buffer.from(JSON.stringify(regions, null, 2)), 'json');
  const samples = {};
  for (const value of ['off', 'blur', 'plate', 'halo']) {
    await mode(value);
    if (value === 'plate') { await page.getByRole('combobox', { name: '底板色调', exact: true }).selectOption('light'); await range('底板不透明度', 70); }
    if (value === 'halo') { await page.getByRole('combobox', { name: '柔光色调', exact: true }).selectOption('light'); await range('柔光范围', 8); await range('柔光浓度', 85); }
    check(value + ': only current mode exposes adjustment controls', await page.getByRole('slider', { name: '模糊强度', exact: true }).count() === (value === 'blur' ? 1 : 0)
      && await page.getByRole('slider', { name: '底板不透明度', exact: true }).count() === (value === 'plate' ? 1 : 0)
      && await page.getByRole('slider', { name: '柔光浓度', exact: true }).count() === (value === 'halo' ? 1 : 0));
    await close(); samples[value] = await capture('comparison-' + value); await screenshot('comparison-' + value);
    check(value + ': effect paint is exclusive', await page.locator('.markdown-panes').evaluate((n, value) =>
      (n.hasAttribute('data-reading-plate') ? 1 : 0) + (n.hasAttribute('data-text-halo') ? 1 : 0) + (n.closest('.markdown-document').querySelector('.markdown-local-background-blur') ? 1 : 0) === (value === 'off' ? 0 : 1)
      && getComputedStyle(n.closest('.markdown-document'), '::after').display === 'none', value));
  }
  const blurred = await compare(samples.off, samples.blur, regions);
  artifact('metrics-blur', Buffer.from(JSON.stringify(blurred, null, 2)), 'json');
  check(`true local blur reduces near-image detail (${blurred.near.beforeEnergy.toFixed(2)} → ${blurred.near.afterEnergy.toFixed(2)})`, blurred.near.beforeEnergy > 3 && blurred.near.afterEnergy < blurred.near.beforeEnergy * .55);
  check('far image pixels stay sharp and unchanged', blurred.far.max === 0 && blurred.far.beforeEnergy > 3);
  check(`foreground glyph interiors stay sharp (${blurred.core} pixels)`, blurred.core > 10 && blurred.coreChanged === 0);
  for (const value of ['plate', 'halo']) { const d = await compare(samples.off, samples[value], regions); check(value + ': visible pixel effect with unchanged outer image', d.all.max > 10 && d.all.changed > 100 && (value === 'plate' ? d.edge.max : d.far.max) === 0); }
  // WebView2 GPU text raster edges can differ by a single 8-bit level after
  // compositing. Bound both magnitude and affected area, and require unchanged
  // opaque glyph interiors. Raw before/after/control frames remain available.
  const quiet = d => d.all.max <= (desktop ? 1 : 0) && d.all.changed <= (desktop ? Math.ceil(d.all.total / 500) : 0) && d.coreChanged === 0;
  await mode('blur'); await range('模糊强度', 0); await close();
  const zero = await compare(samples.off, await capture('blur-zero'));
  artifact('metrics-zero', Buffer.from(JSON.stringify(zero, null, 2)), 'json');
  check('zero blur restores original pixels within documented raster rounding', quiet(zero));
  await mode('halo'); await range('柔光浓度', 0); await close();
  const haloZeroFrame = await capture('halo-zero');
  const haloZero = await compare(samples.off, haloZeroFrame);
  artifact('metrics-halo-zero', Buffer.from(JSON.stringify(haloZero, null, 2)), 'json');
  await mode('off'); await close();
  const offControl = await capture('off-after-halo-zero');
  const controlDelta = await compare(haloZeroFrame, offControl);
  artifact('metrics-halo-zero-control', Buffer.from(JSON.stringify(controlDelta, null, 2)), 'json');
  check('zero halo restores original pixels and matches a subsequent off control', quiet(haloZero) && quiet(controlDelta));
  await mode('blur'); await range('模糊强度', 4); await close();
  check('blur strength changes actual image pixels', (await compare(samples.blur, await capture('blur-strength-4'))).all.changed > 100);
  await mode('blur'); await range('模糊强度', 12); await range('扩散范围', 2); await close();
  check('spread changes actual local image pixels', (await compare(samples.blur, await capture('blur-spread-2'))).all.changed > 100);
  await mode('blur'); await range('扩散范围', 14); await close();
  await mode('blur'); await range('模糊强度', 12); await close();
  const firstMask = await page.locator('.markdown-local-background-blur path').getAttribute('d');
  await page.locator('.markdown-preview-pane').evaluate(n => n.scrollTop = 450); await page.waitForTimeout(240);
  check('scroll updates the local visible mask', firstMask !== await page.locator('.markdown-local-background-blur path').getAttribute('d'));
  await screenshot('blur-scrolled');
  const scrollTop = await page.locator('.markdown-preview-pane').evaluate(n => n.scrollTop);
  for (const value of ['off', 'plate', 'halo', 'blur']) { await mode(value); await close();
    check(value + ': enhancement switch preserves reading scroll', await page.locator('.markdown-preview-pane').evaluate(n => n.scrollTop) === scrollTop);
  }
  await page.locator('.markdown-preview-pane').evaluate(n => n.scrollTop = 0);
  for (const input of ['standard', 'compatible']) {
    await page.getByRole('button', { name: '编辑外观', exact: true }).click();
    await page.getByRole('combobox', { name: '正文输入方式', exact: true }).selectOption(input);
    await page.getByRole('button', { name: '编辑外观', exact: true }).click();
    for (const display of ['源码', '即时编辑', '分栏', '阅读预览']) {
      await page.getByRole('button', { name: display, exact: true }).click();
      await page.evaluate(() => document.querySelectorAll('.cm-scroller,.markdown-native-input,.markdown-preview-pane').forEach(n => { n.scrollTop = 0; }));
      await mode('off'); await close(); const a = await capture(`${input}-${display}-off`);
      await mode('blur'); await close(); const b = await capture(`${input}-${display}-blur`);
      const d = await compare(a, b);
      artifact(`metrics-${input}-${display}`, Buffer.from(JSON.stringify(d, null, 2)), 'json');
      check(`${input} ${display}: actual pixels show local background blur`, d.all.max > 5 && d.all.changed > 200);
      check(`${input} ${display}: glyph interiors stay unchanged`, d.crossCore > 5 && d.crossChanged === 0 && d.coreChanged === 0);
      await screenshot(`blur-${input}-${display}`);
    }
  }
  if (!desktop) {
    const response = await page.evaluate(async () => {
      const mcp = window.editorAcceptance.mcp; let id = 700;
      const call = async (name, args) => (await mcp.handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result.structuredContent;
      const get = await call('markdown_reading_enhancement_v2', { action: 'get' });
      const args = { action: 'change', operationId: crypto.randomUUID(), sessionId: get.snapshot.sessionId, expectedVersion: get.snapshot.version, patch: { kind: 'halo', values: { tone: 'dark', radius: 9, opacity: 65 } } };
      const changed = await call('markdown_reading_enhancement_v2', args), repeated = await call('markdown_reading_enhancement_v2', args);
      const snap = changed.snapshot;
      const plate = await call('markdown_reading_plate_v1', { action: 'change', operationId: crypto.randomUUID(), sessionId: snap.sessionId, expectedVersion: snap.version, patch: { tone: 'dark', opacity: 65 } });
      return { changed, repeated, plate };
    });
    check('new MCP parameter mutation retains current blur mode and original receipt', response.changed.snapshot.value.enhancement.mode === 'blur' && JSON.stringify(response.changed) === JSON.stringify(response.repeated));
    await open();
    check('legacy MCP explicitly switches to the same exclusive plate UI', await page.getByRole('combobox', { name: '阅读增强', exact: true }).inputValue() === 'plate'
      && await page.getByRole('combobox', { name: '底板色调', exact: true }).inputValue() === 'dark'); await close();
    for (const theme of ['light', 'dark']) {
      await page.evaluate(theme => document.documentElement.dataset.theme = theme, theme);
      await mode('blur'); await close(); await screenshot('blur-theme-' + theme);
    }
    for (const width of [375, 560, 1280]) {
      await page.setViewportSize({ width, height: 850 }); await open();
      await page.getByRole('combobox', { name: '阅读增强', exact: true }).scrollIntoViewIfNeeded();
      const r = await page.getByRole('dialog', { name: '文字与背景', exact: true }).boundingBox();
      check(`controls reachable at ${width}px`, r.x >= 0 && r.x + r.width <= width && r.y >= 0 && r.y + r.height <= 850);
      await screenshot('enhancement-controls-' + width); await close();
    }
    await page.emulateMedia({ forcedColors: 'active' });
    check('high contrast suppresses decorative image blur', await page.locator('.markdown-local-background-blur').evaluate(n => getComputedStyle(n).display === 'none'));
    await screenshot('enhancement-high-contrast'); await page.emulateMedia({ forcedColors: 'none' });
  }
  check('all appearance mutations preserve exact source, original editor and selection', await page.locator('.cm-content').evaluate((n, original) => {
    const v = n.cmTile.root.view; return v === window.readingEnhancementView && v.state.doc.toString() === original.source && JSON.stringify(v.state.selection.toJSON()) === JSON.stringify(original.selection);
  }, original));
  await mode('blur'); await range('模糊强度', 12); await range('扩散范围', 14); await close();
  await page.getByRole('button', { name: '源码', exact: true }).click();
  const undo = page.getByRole('button', { name: '撤销编辑', exact: true });
  check('original undo chain is available after all appearance changes', await undo.isEnabled());
  await undo.click();
  check('undo still changes the original document', await page.locator('.cm-content').evaluate(n => n.cmTile.root.view.state.doc.toString()) !== original.source);
  await page.getByRole('button', { name: '重做编辑', exact: true }).click();
  check('redo restores the original source through the same editor', await page.locator('.cm-content').evaluate((n, source) => n.cmTile.root.view === window.readingEnhancementView && n.cmTile.root.view.state.doc.toString() === source, original.source));
  await page.getByRole('button', { name: '阅读预览', exact: true }).click();
  if (!desktop) await checkLocalBlurScroll(page, check, screenshot, artifact);
}
