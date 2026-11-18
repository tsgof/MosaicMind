import { disableAppearanceAutoColor } from './disable-appearance-auto-color.mjs';
import assert from 'node:assert/strict';

// Used by the isolated browser and desktop drivers; all actions target synthetic data.
export async function checkReadingPlate(page, check, screenshot, { desktop = false } = {}) {
  const open = async () => {
    if (!await page.getByRole('dialog', { name: '文字与背景', exact: true }).count()) await page.getByRole('button', { name: '文字颜色', exact: true }).click();
    await page.getByRole('tab', { name: '背景', exact: true }).click();
  };
  const tone = async value => { await open(); await page.getByRole('combobox', { name: '阅读增强', exact: true }).selectOption(value === 'off' ? 'off' : 'plate'); if (value !== 'off') await page.getByRole('combobox', { name: '底板色调', exact: true }).selectOption(value); };
  const range = async (name, value) => {
    const slider = page.getByRole('slider', { name, exact: true });
    await slider.focus(); await page.keyboard.press('Home');
    if (value === 100) await page.keyboard.press('End');
    else for (let i = 0; i < value; i++) await page.keyboard.press('ArrowRight');
  };
  const settle = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const capture = async () => {
    await settle();
    const pane = await page.locator('.markdown-panes').boundingBox();
    return {
      edge: await page.screenshot({ clip: { x: pane.x + 2, y: pane.y + 2, width: 6, height: 6 } }),
      center: await page.screenshot({ clip: { x: pane.x + pane.width / 4 - 8, y: pane.y + 2, width: 16, height: 6 } }),
    };
  };
  await page.getByRole('button', { name: '源码', exact: true }).click();
  await page.getByRole('textbox', { name: '笔记正文', exact: true }).click(); await page.keyboard.press('Control+Home');
  await open(); await page.getByRole('tab', { name: '文字', exact: true }).click();
  await page.getByRole('button', { name: '默认颜色', exact: true }).click();
  const original = await page.locator('.cm-content').evaluate(n => n.cmTile.root.view.state.doc.toString());
  await page.locator('.cm-content').evaluate(n => { window.readingPlateView = n.cmTile.root.view; window.readingPlateSelection = window.readingPlateView.state.selection.toJSON(); });
  await tone('off');
  await disableAppearanceAutoColor(page);
  await page.getByRole('button', { name: '图片', exact: true }).click();
  const bitmap = await page.evaluate(() => {
    const c = document.createElement('canvas'); c.width = 1200; c.height = 800;
    const ctx = c.getContext('2d'); ctx.fillStyle = '#388a91'; ctx.fillRect(0, 0, 1200, 800);
    for (let x = 0; x < 1200; x += 12) for (let y = 0; y < 800; y += 12) {
      ctx.fillStyle = (x + y) % 24 ? '#edbe7c' : '#225868'; ctx.fillRect(x, y, 6, 6);
    }
    return c.toDataURL().split(',')[1];
  });
  await page.getByLabel('上传背景图片', { exact: true }).setInputFiles({ name: '阅读底板合成棋盘.png', mimeType: 'image/png', buffer: Buffer.from(bitmap, 'base64') });
  await page.locator('.appearance-image-name').filter({ hasText: '阅读底板合成棋盘.png' }).waitFor();

  await page.keyboard.press('Escape');
  await screenshot('reading-plate-before');
  for (const inputMode of ['standard', 'compatible']) {
    await page.getByRole('button', { name: '编辑外观', exact: true }).click();
    await page.getByRole('combobox', { name: '正文输入方式', exact: true }).selectOption(inputMode);
    await page.getByRole('button', { name: '编辑外观', exact: true }).click();
    for (const mode of ['源码', '即时编辑', '分栏', '阅读预览']) {
      await page.getByRole('button', { name: mode, exact: true }).click();
      await tone('off'); await page.keyboard.press('Escape');
      await page.evaluate(() => document.querySelectorAll('.cm-scroller, .markdown-native-input, .markdown-preview-pane').forEach(n => { n.scrollTop = 0; }));
      const before = await capture();
      await tone('light'); await range('底板不透明度', 80); await page.keyboard.press('Escape');
      const light = await capture();
      check(`${inputMode} ${mode}: plate changes body pixels and leaves image edge pixels intact`, !before.center.equals(light.center) && before.edge.equals(light.edge));
      const text = mode === '阅读预览' ? page.locator('.markdown-preview-body p').first() : page.locator(inputMode === 'compatible' ? '.markdown-native-input' : '.cm-content');
      check(`${inputMode} ${mode}: light plate has dark text and no foreground blur`, await text.evaluate(n => getComputedStyle(n).color === 'rgb(29, 41, 39)' && getComputedStyle(n).filter === 'none' && getComputedStyle(n).opacity === '1'));
      if (inputMode === 'standard' && mode === '源码') check('active line adapts to the plate instead of covering dark text with an opaque dark row', await page.locator('.cm-activeLine').evaluate(n => getComputedStyle(n).backgroundColor.includes('0.08')));
      await screenshot(`reading-plate-${inputMode}-${mode}-light`);
      await tone('dark'); await page.keyboard.press('Escape');
      const dark = await capture();
      check(`${inputMode} ${mode}: dark plate changes only body pixels`, !light.center.equals(dark.center) && before.edge.equals(dark.edge));
      check(`${inputMode} ${mode}: dark plate has light text`, await text.evaluate(n => getComputedStyle(n).color === 'rgb(237, 241, 242)'));
      await screenshot(`reading-plate-${inputMode}-${mode}-dark`);
      await tone('light'); await range('底板不透明度', 0); await page.keyboard.press('Escape');
      const transparent = await capture();
      check(`${inputMode} ${mode}: zero opacity exposes original body image pixels`, before.center.equals(transparent.center));
    }
  }
  await tone('auto'); await range('底板不透明度', 100); await page.keyboard.press('Escape');
  if (!desktop) {
    for (const theme of ['light', 'dark']) {
      await page.evaluate(theme => document.documentElement.dataset.theme = theme, theme);
      const expected = theme === 'dark' ? 'rgb(237, 241, 242)' : 'rgb(29, 41, 39)';
      check('auto plate follows ' + theme, await page.locator('.markdown-preview-body p').first().evaluate((n, expected) => getComputedStyle(n).color === expected, expected));
      await screenshot('reading-plate-auto-' + theme);
    }
  }
  await tone('light'); await range('底板不透明度', 80); await page.keyboard.press('Escape');
  check('plate suppresses global background blur and tint', await page.locator('.markdown-panes').evaluate(n => getComputedStyle(n.closest('.markdown-document'), '::after').display === 'none'));
  // The plate remains paint on the viewport when a long document scrolls.
  const scroll = await page.locator('.markdown-preview-pane').evaluate(n => { const top = n.scrollTop; n.scrollTop = n.scrollHeight; return { top, actual: n.scrollTop, max: n.scrollHeight - n.clientHeight }; });
  check('reading body can scroll with the plate enabled', scroll.actual >= 0 && (scroll.max <= 0 || scroll.actual > 0));
  await screenshot('reading-plate-scrolled');
  await page.locator('.markdown-preview-pane').evaluate((n, top) => { n.scrollTop = top; }, scroll.top);
  await tone('off'); await page.keyboard.press('Escape');
  check('off never restores legacy global blur', await page.locator('.markdown-panes').evaluate(n => getComputedStyle(n.closest('.markdown-document'), '::after').display === 'none' && !n.hasAttribute('data-reading-plate')));
  await tone('light');
  await page.getByRole('tab', { name: '文字', exact: true }).click();
  await page.getByRole('textbox', { name: '文字颜色 HEX', exact: true }).fill('#8e44ad');
  await page.getByRole('button', { name: '应用颜色', exact: true }).click();
  check('explicit default text color overrides plate tone without modifying the source', await page.locator('.markdown-preview-body p').first().evaluate(n => getComputedStyle(n).color === 'rgb(142, 68, 173)'));
  await open(); await page.getByRole('tab', { name: '文字', exact: true }).click();
  await page.getByRole('button', { name: '默认颜色', exact: true }).click();
  check('resetting default color restores the plate text tone', await page.locator('.markdown-preview-body p').first().evaluate(n => getComputedStyle(n).color === 'rgb(29, 41, 39)'));
  await open();
  if (!desktop) {
    for (const width of [375, 560, 1280]) {
      await page.setViewportSize({ width, height: 850 }); await settle();
      const box = await page.getByRole('dialog', { name: '文字与背景', exact: true }).boundingBox();
      check('plate controls fit ' + width + 'px', box.x >= 0 && box.x + box.width <= width && box.y >= 0 && box.y + box.height <= 850);
      await screenshot('reading-plate-controls-' + width);
      await page.keyboard.press('Escape'); await screenshot('reading-plate-body-' + width); await open();
    }
  }
  await page.keyboard.press('Escape');
  if (!desktop) {
    const response = await page.evaluate(async () => {
      const mcp = window.editorAcceptance.mcp;
      const get = await mcp.handle({ jsonrpc: '2.0', id: 201, method: 'tools/call', params: { name: 'markdown_reading_plate_v1', arguments: { action: 'get' } } });
      const snapshot = get.result.structuredContent.snapshot;
      const command = { action: 'change', operationId: crypto.randomUUID(), sessionId: snapshot.sessionId, expectedVersion: snapshot.version, patch: { tone: 'dark', opacity: 65 } };
      const result = await mcp.handle({ jsonrpc: '2.0', id: 202, method: 'tools/call', params: { name: 'markdown_reading_plate_v1', arguments: command } });
      const repeated = await mcp.handle({ jsonrpc: '2.0', id: 203, method: 'tools/call', params: { name: 'markdown_reading_plate_v1', arguments: command } });
      return { result: result.result.structuredContent, repeated: repeated.result.structuredContent };
    });
    await settle();
    check('MCP returns an applied original receipt', response.result.state === 'applied' && JSON.stringify(response.result) === JSON.stringify(response.repeated));
    check('MCP plate changes immediately update rendered reading text', await page.locator('.markdown-preview-body p').first().evaluate(n => getComputedStyle(n).color === 'rgb(237, 241, 242)'));
    await open();
    check('MCP plate state is reflected in the same UI controls', await page.getByRole('combobox', { name: '底板色调', exact: true }).inputValue() === 'dark' && await page.getByRole('slider', { name: '底板不透明度', exact: true }).inputValue() === '65');
    await screenshot('reading-plate-mcp-ui');
    await tone('light'); await range('底板不透明度', 80); await page.keyboard.press('Escape');
  }
  check('plate keeps exact source, editor and selection', await page.locator('.cm-content').evaluate((n, original) => {
    const view = n.cmTile.root.view; return view === window.readingPlateView && view.state.doc.toString() === original && JSON.stringify(view.state.selection.toJSON()) === JSON.stringify(window.readingPlateSelection);
  }, original));
  assert.ok(await page.getByRole('button', { name: '文字颜色', exact: true }).isEnabled());
}
