import { checkMarkdownImageWidthDrag, startImageWidthDrag } from './check-markdown-image-width-drag.mjs';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';
import assert from 'node:assert/strict';

// Production editor/parser/cache in real Edge; only the native byte-read port
// is replaced by an explicit single-note synthetic resource fixture.
export async function checkMarkdownImages(page, check, screenshot) {
  const button = name => page.getByRole('button', { name, exact: true });
  const source = () => page.evaluate(() => window.editorAcceptance.store.getState().draft.content.source);
  const original = await source();
  const fixture = await page.evaluate(() => {
    const a = window.editorAcceptance, session = a.store.getState().session, id = crypto.randomUUID();
    const canvas = document.createElement('canvas'); canvas.width = 640; canvas.height = 320;
    const ctx = canvas.getContext('2d');
    for (let x = 0; x < 640; x += 20) for (let y = 0; y < 320; y += 20) { ctx.fillStyle = (x + y) % 40 ? '#e87c42' : '#2c74ac'; ctx.fillRect(x, y, 20, 20); }
    const bytes = [...Uint8Array.from(atob(canvas.toDataURL().split(',')[1]), c => c.charCodeAt(0))];
    window.__TAURI_INTERNALS__ = { invoke: async (command, args) => {
      if (command !== 'read_document_resource' || args.noteId !== session.noteId || args.id !== id) throw new Error('Synthetic resource scope denied');
      return { bytes, mime: 'image/png', name: '合成棋盘.png' };
    } };
    const image = `![合成棋盘](mosaicmind-resource:${id} "保留标题")`;
    const source = `图片调整验收\n\n${image}\n\n末尾 🧩  \n`;
    const view = a.view(); view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: source }, selection: { anchor: 0 } });
    return { image, source, noteId: session.noteId };
  });
  await selectMarkdownDisplay(page, '分栏');
  const img = page.locator('.markdown-preview-body .managed-resource-image img').first();
  await img.waitFor(); await img.evaluate(n => n.decode());
  check('authorized synthetic resource is decoded with original dimensions', await img.evaluate(n => n.naturalWidth === 640 && n.naturalHeight === 320 && n.src.startsWith('blob:')));
  await screenshot('images-original-dark');
  if (!process.argv.includes('--image-negative-control')) await checkMarkdownImageWidthDrag({ page, img, source, fixture, check, screenshot });
  await selectMarkdownDisplay(page, '源码');
  await page.evaluate(() => {
    const v = window.editorAcceptance.view();
    v.dispatch({ selection: { anchor: v.state.doc.toString().indexOf('合成棋盘') + 1 }, scrollIntoView: true }); v.focus();
  });
  await page.keyboard.press('Control+Alt+Enter');
  await page.getByRole('region', { name: '图片调整' }).waitFor();
  check('source caret opens the existing managed image panel', await page.getByRole('spinbutton', { name: '图片宽度' }).isVisible());
  await button('关闭图片调整').click();
  await selectMarkdownDisplay(page, '分栏');
  await button('调整图片').first().click();
  const width = page.getByRole('spinbutton', { name: '图片宽度', exact: true });
  await width.fill('240'); await page.getByRole('combobox', { name: '图片对齐' }).selectOption('center');
  const panelImage = page.locator('.image-editor-preview img'); await panelImage.waitFor(); await panelImage.evaluate(n => n.decode());
  check('staged real preview has the requested 240 by 120 dimensions', await panelImage.evaluate(n => n.getBoundingClientRect().width === 240 && n.getBoundingClientRect().height === 120));
  check('staging does not change authoritative source', await source() === fixture.source);
  await screenshot('images-staged-dark');
  await width.press('Control+Enter');
  await page.waitForFunction(() => document.querySelector('.markdown-preview-body img')?.getBoundingClientRect().width === 240);
  check('applied real pixels preserve 2:1 aspect ratio', await img.evaluate(n => n.getBoundingClientRect().height === 120));
  const applied = await source();
  check('only one exact image is wrapped; alt title and resource identity survive', applied === fixture.source.replace(fixture.image, `:image[${fixture.image}]{width="240px" align="center"}`));
  check('image centers in the actual content column', await img.evaluate(n => { const a = n.getBoundingClientRect(), b = n.closest('p').getBoundingClientRect(); return Math.abs((a.left + a.right) / 2 - (b.left + b.right) / 2) < 2; }));
  await screenshot('images-applied-dark');
  await button('关闭图片调整').click(); await button('撤销编辑').click();
  check('one undo restores the original full source', await source() === fixture.source);
  await button('重做编辑').click(); check('redo restores size metadata', await source() === applied);
  await page.evaluate(() => window.editorAcceptance.view().dispatch({ selection: { anchor: 0 } }));
  await selectMarkdownDisplay(page, '即时编辑'); await page.locator('.cm-live-image').waitFor();
  check('live thumbnail hides the presentation wrapper and labels full-preview behavior', await page.locator('.cm-live-image').textContent().then(t => t.includes('缩略图') && t.includes('240px')));
  await screenshot('images-live-dark');
  await selectMarkdownDisplay(page, '分栏'); await button('调整图片').first().click();
  await page.getByRole('combobox', { name: '图片宽度单位' }).selectOption('%'); await width.fill('50');
  await page.getByRole('combobox', { name: '图片对齐' }).selectOption('right');
  await button('应用图片调整').click(); await button('关闭图片调整').click();
  await page.waitForFunction(() => document.querySelector('.markdown-preview-body .managed-resource-image')?.style.width === '50%');
  check('percentage width and right alignment use the actual content column', await img.evaluate(n => { const a = n.getBoundingClientRect(), b = n.closest('p').getBoundingClientRect(); return Math.abs(a.width - b.width / 2) < 2 && Math.abs(a.right - b.right) < 2 && Math.abs(a.width / a.height - 2) < .02; }));
  await screenshot('images-percentage-dark');
  const percentage = await source();
  await page.setViewportSize({ width: 560, height: 850 });
  await page.evaluate(() => { document.documentElement.dataset.theme = 'light'; });
  const originalWidth = await img.evaluate(n => n.getBoundingClientRect().width);
  const narrowWidth = Math.round(originalWidth + 24);
  await startImageWidthDrag(page, -24); // Right alignment anchors the right edge.
  check('right-aligned drag grows to the left and remains in the narrow column', await img.evaluate((n, width) => { const a = n.getBoundingClientRect(), b = n.closest('p').getBoundingClientRect(); return Math.abs(a.right - b.right) < 2 && Math.abs(a.width - width) <= 1 && a.left >= b.left; }, narrowWidth));
  check('narrow drag has a CSS width preview without changing the percentage', await source() === percentage);
  await screenshot('images-width-drag-light-560');
  await page.mouse.up();
  check('drag stores CSS pixels and keeps the right alignment', (await source()) === percentage.replace('width="50%"', `width="${narrowWidth}px"`));
  await button('撤销编辑').click();
  check('undo restores the previous percentage, not a measured width', await source() === percentage);
  await page.setViewportSize({ width: 1280, height: 850 });
  await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
  await button('调整图片').first().click(); await width.fill('45');
  const tool = await page.evaluate(async () => {
    const a = window.editorAcceptance, s = a.store.getState().session;
    return a.mcp.handle({ jsonrpc: '2.0', id: crypto.randomUUID(), method: 'tools/call', params: { name: 'markdown_images_v1', arguments: { projectId: null, noteId: s.noteId, sessionId: s.sessionId, expectedRevision: s.baseRevision, localVersion: s.localVersion } } });
  });
  const metadata = tool.result.structuredContent.images[0];
  check('MCP query reports verified current presentation', metadata.presentation.width === '50%' && metadata.presentation.align === 'right');
  const edited = await page.evaluate(async metadata => {
    const a = window.editorAcceptance, s = a.store.getState().session;
    return a.mcp.handle({ jsonrpc: '2.0', id: crypto.randomUUID(), method: 'tools/call', params: { name: 'markdown_image_v1', arguments: { projectId: null, noteId: s.noteId, sessionId: s.sessionId, expectedRevision: s.baseRevision, localVersion: s.localVersion, operationId: crypto.randomUUID(), plan: { source: s.draft.content.source, imageFrom: metadata.imageFrom, action: { kind: 'set', presentation: { width: '180px', align: 'left' } } } } } });
  }, metadata);
  check('MCP shared handler changes the mounted editor', edited.result.structuredContent.state === 'draft_applied');
  check('external edit keeps staged user size and blocks stale apply', await width.inputValue() === '45' && await button('应用图片调整').isDisabled());
  await screenshot('images-conflict-dark');
  await button('放弃图片修改并重新载入').click();
  await page.evaluate(async () => { document.documentElement.dataset.theme = 'light'; await window.editorAcceptance.settings.getState().change({ inputMode: 'compatible' }); });
  await width.fill('200'); await width.press('Tab');
  check('Tab keeps standard focus navigation in compatible mode', await page.getByRole('combobox', { name: '图片宽度单位' }).evaluate(n => n === document.activeElement));
  await button('应用图片调整').click();
  for (const w of [760, 560]) {
    await page.setViewportSize({ width: w, height: 850 });
    check('image controls remain inside the viewport at ' + w, await page.locator('.markdown-image-editor').evaluate(n => n.scrollWidth <= n.clientWidth));
    await screenshot('images-light-' + w);
  }
  await checkCropPreview(page, check, screenshot, source);
  await button('恢复原尺寸与行内').click(); await button('应用图片调整').click();
  check('reset restores exact original image syntax', await source() === fixture.source);
  await button('删除此处引用').click(); await button('应用图片调整').click();
  check('delete only removes this reference', await source() === fixture.source.replace(fixture.image, ''));
  await button('关闭图片调整').click(); await button('撤销编辑').click();
  check('deleting reference is reversible in a single undo', await source() === fixture.source);
  await selectMarkdownDisplay(page, '阅读预览');
  await img.waitFor(); await img.evaluate(n => n.decode());
  check('reading mode retains the original resource without mutation controls', await button('调整图片').count() === 0 && await img.evaluate(n => n.naturalWidth === 640));
  await screenshot('images-reading-light');
  await selectMarkdownDisplay(page, '分栏');
  await page.evaluate(original => { const v = window.editorAcceptance.view(); v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: original }, selection: { anchor: 0 } }); }, original);
  assert.ok(await source() === original);
  await page.setViewportSize({ width: 1280, height: 850 });
}

export async function configureImageNegativeControls(page) {
  if (process.argv.includes('--image-width-drag-negative-control')) {
    await page.route('**/src/editor/usePreviewImageWidth.tsx', async route => {
      const response = await route.fetch(), original = await response.text();
      const marker = 'if (current?.id === event.pointerId) setPending(valueAt(current, event.clientX));';
      assert.ok(original.includes(marker), 'Negative control must intercept the actual drag preview update');
      await route.fulfill({ response, body: original.replace(marker, '') });
    });
  }
  if (process.argv.includes('--image-negative-control')) {
    await page.route('**/src/domain/markdownImagePresentation.ts', async route => {
      const response = await route.fetch(), original = await response.text();
      const marker = 'function imagePresentationStyle(value) {';
      assert.ok(original.includes(marker), 'Negative control must intercept actual presentation styles');
      await route.fulfill({ response, body: original.replace(marker, marker + ' return {};') });
    });
  }
}

async function checkCropPreview(page, check, screenshot, source) {
  const button = name => page.getByRole('button', { name, exact: true });
  const crop = button('裁剪图片');
  const before = await source();
  await crop.focus(); await crop.press('Enter');
  const cancel = button('取消裁剪');
  const width = page.getByRole('spinbutton', { name: '裁剪宽度' });
  await width.waitFor();
  check('crop enters through the keyboard and places focus inside the preview', await cancel.evaluate(n => document.activeElement === n));
  await width.fill('500.5');
  check('fractional crop dimensions are rejected', await button('准备裁剪副本').isDisabled());
  await width.fill('320');
  await page.getByRole('spinbutton', { name: '左偏移' }).fill('128');
  check('crop overlay is visible in the selected range at 560 px', await page.locator('.image-crop-region').evaluate(n => {
    const a = n.getBoundingClientRect(), b = n.parentElement.getBoundingClientRect();
    return Math.abs((a.left - b.left) / b.width - 0.2) < 0.01 && Math.abs(a.width / b.width - 0.5) < 0.01 &&
      getComputedStyle(n).boxShadow !== 'none' && n.closest('.markdown-image-editor').scrollWidth <= n.closest('.markdown-image-editor').clientWidth;
  }));
  await screenshot('image-crop-light-560');
  await page.evaluate(() => document.documentElement.dataset.theme = 'dark');
  await screenshot('image-crop-dark-560');
  await page.evaluate(() => document.documentElement.dataset.theme = 'light');
  await width.press('Escape');
  await crop.evaluate(async n => { await new Promise(resolve => requestAnimationFrame(resolve)); if (n !== document.activeElement) throw Error('Crop cancel must restore focus'); });
  check('Escape closes crop preview, restores its entry focus and leaves source unchanged', await source() === before);
}
