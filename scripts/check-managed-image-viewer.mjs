import { selectMarkdownDisplay } from './select-markdown-display.mjs';

export async function checkManagedImageViewer(page, check, screenshot) {
  if (process.argv.includes('--image-viewer-authorization-negative-control')) {
    await page.route('**/src/editor/ManagedImageViewer.tsx', async route => {
      const response = await route.fetch(), body = await response.text();
      const call = /verifyManagedImage\(noteId, image\.id\)/u;
      if (!call.test(body)) throw new Error('Failed to inject missing native authorization check');
      await route.fulfill({ response, body: body.replace(call, 'Promise.resolve()') });
    });
    await page.reload();
    await page.getByRole('textbox', { name: '笔记正文' }).waitFor();
  }
  const source = await page.evaluate(() => {
    const a = window.editorAcceptance, view = a.view(), noteId = a.store.getState().session.noteId;
    const id = crypto.randomUUID(), next = crypto.randomUUID(), missing = crypto.randomUUID(), canvas = document.createElement('canvas');
    canvas.width = 1280; canvas.height = 640;
    const ctx = canvas.getContext('2d');
    for (let y = 0; y < canvas.height; y += 80) for (let x = 0; x < canvas.width; x += 80) {
      ctx.fillStyle = (x + y) % 160 ? '#2c74ac' : '#e87c42'; ctx.fillRect(x, y, 80, 80);
    }
    const bytes = [...Uint8Array.from(atob(canvas.toDataURL().split(',')[1]), value => value.charCodeAt(0))];
    const state = window.viewerAcceptance = { mode: 'allow', verified: 0, urls: [], releases: [] };
    const create = URL.createObjectURL.bind(URL), revoke = URL.revokeObjectURL.bind(URL);
    URL.createObjectURL = blob => { const url = create(blob); if (blob.type === 'image/png') state.urls.push(url); return url; };
    URL.revokeObjectURL = url => { state.releases.push(url); revoke(url); };
    window.__TAURI_INTERNALS__ = { invoke: async (cmd, params) => {
      if (params.noteId !== noteId || ![id, next].includes(params.id)) throw new Error('资源缺失或未获此文档关联授权');
      if (cmd === 'read_document_resource') return { bytes, mime: 'image/png', name: '合成大图.png' };
      if (cmd !== 'verify_document_resource') throw new Error('Unexpected command: ' + cmd);
      if (params.id === next) {
        if (state.mode === 'deny-neighbor') throw new Error('相邻图片授权已撤销');
        return;
      }
      state.verified++;
      if (state.mode === 'deny') throw new Error('此文档的关联授权已撤销');
      if (state.mode === 'delay') await new Promise(done => { state.resolve = done; });
    } };
    const source = `图片查看器验收\n\n${'正文\n\n'.repeat(15)}![合成大图](mosaicmind-resource:${id})\n\n![同文档缩略图](mosaicmind-resource:${next})\n\n![没有授权的图片](mosaicmind-resource:${missing})\n\n末尾  \n`;
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: source } });
    return source;
  });
  const sourceNow = () => page.evaluate(() => window.editorAcceptance.store.getState().draft.content.source);
  const button = name => page.getByRole('button', { name, exact: true });
  const trigger = button('查看图片：合成大图'), missing = button('查看图片：没有授权的图片');
  const dialog = page.getByRole('dialog', { name: '查看图片', exact: true });
  const stage = dialog.locator('.viewer-canvas');
  const image = stage.getByRole('img', { name: '合成大图' });
  const transform = (xx, yy, xy, yx) => page.waitForFunction(([xx, yy, xy, yx]) => {
    const node = document.querySelector('.viewer-canvas img');
    if (!node) return false;
    const matrix = new DOMMatrixReadOnly(getComputedStyle(node).transform);
    return [matrix.a - xx, matrix.d - yy, matrix.b - xy, matrix.c - yx].every(value => Math.abs(value) < .02);
  }, [xx, yy, xy, yx]);
  const preview = page.locator('.markdown-preview-pane');
  const scroll = () => preview.evaluate(node => node.scrollTop);
  const mode = value => page.evaluate(value => { window.viewerAcceptance.mode = value; }, value);
  await selectMarkdownDisplay(page, '分栏');
  await page.locator('.markdown-preview-body .managed-resource-image').first().scrollIntoViewIfNeeded();
  await trigger.scrollIntoViewIfNeeded();
  await screenshot('image-viewer-before-dark');
  await button('查看图片：同文档缩略图').waitFor();
  const before = await scroll();
  await trigger.press('Enter');
  await image.waitFor(); await image.evaluate(node => node.decode());
  check('keyboard opens only the authorized image at its natural size', await image.evaluate(node => node.naturalWidth === 1280 && node.naturalHeight === 640));
  check('opening viewer keeps the document read-only and close button focused', await sourceNow() === source && await button('关闭').evaluate(node => node === document.activeElement));
  await screenshot('image-viewer-fit-dark');
  check('renders the original Viewer.js fixed overlay, toolbar and thumbnails', await dialog.evaluate(node => {
    const viewer = node.querySelector('.viewer-container.viewer-fixed.viewer-backdrop');
    return Boolean(viewer?.querySelector('.viewer-footer .viewer-toolbar .viewer-rotate-right')) && viewer.querySelectorAll('.viewer-list li').length === 2;
  }));
  await dialog.locator('.viewer-rotate-right[aria-disabled="false"]').waitFor();
  await page.keyboard.press('Tab');
  check('Tab from the corner close wraps to the original bottom toolbar', await button('放大').evaluate(node => node === document.activeElement));
  await button('向右旋转').press('Enter'); await transform(0, 0, 1, -1);
  check('right rotation changes the actual image matrix by 90 degrees', true);
  await screenshot('image-viewer-rotate-dark');
  await button('向左旋转').press('Space'); await transform(1, 1, 0, 0);
  await button('水平翻转').click(); await transform(-1, 1, 0, 0);
  await button('垂直翻转').click(); await transform(-1, -1, 0, 0);
  await button('重置视图').click(); await transform(1, 1, 0, 0);
  check('left rotation, horizontal/vertical flip and reset change the actual result', true);
  await button('原始尺寸（100%）').click();
  await page.waitForFunction(() => Math.abs(document.querySelector('.viewer-canvas img').getBoundingClientRect().width - 1280) < 1);
  await button('放大').click();
  await page.waitForFunction(() => document.querySelector('.viewer-canvas img').getBoundingClientRect().width > 1407);
  const bounds = await stage.boundingBox(), start = await image.boundingBox();
  const x = bounds.x + bounds.width * .35, y = bounds.y + bounds.height * .35;
  await page.mouse.move(x, y);
  await page.mouse.down(); await page.mouse.move(x + 80, y + 48, { steps: 8 }); await page.mouse.up();
  await page.waitForFunction(left => document.querySelector('.viewer-canvas img').getBoundingClientRect().left > left + 60, start.x, { timeout: 6000 });
  check('zoom and pointer drag resize and pan the canvas, not the document', await sourceNow() === source);
  await button('下一张').click();
  await stage.getByRole('img', { name: '同文档缩略图' }).waitFor();
  await button('上一张').click(); await image.waitFor();
  check('navigation only includes two authorized mounted images', await dialog.locator('.viewer-list li').count() === 2);
  await button('幻灯片播放').click();
  await dialog.locator('.viewer-player.viewer-show').waitFor();
  await page.keyboard.press('Escape');
  await dialog.locator('.viewer-player.viewer-show').waitFor({ state: 'detached' });
  check('slideshow is local and Esc stops it before closing the viewer', await dialog.isVisible() && await sourceNow() === source);
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'detached' });
  check('Escape restores the invoking image focus and document scroll', await trigger.evaluate(node => node === document.activeElement) && await scroll() === before);
  check('unavailable inline image cannot be opened', await missing.count() === 0);

  await mode('deny');
  await trigger.press('Enter');
  const denied = dialog.getByRole('alert').getByText('图片不可用：此文档的关联授权已撤销');
  await denied.or(image).waitFor();
  check('revoked binding blocks full-size display even if the inline Blob was cached', await denied.isVisible() && await image.count() === 0);
  await screenshot('image-viewer-revoked');
  await mode('allow');
  await dialog.getByRole('button', { name: '重试查看' }).click();
  await image.waitFor();
  check('retry performs a new native verification rather than trusting the cached Blob', await page.evaluate(() => window.viewerAcceptance.verified) === 3);
  await dialog.getByRole('button', { name: '关闭', exact: true }).click();
  await dialog.waitFor({ state: 'detached' });

  await mode('delay');
  await trigger.press('Enter'); await dialog.getByRole('status').waitFor();
  await page.waitForFunction(() => typeof window.viewerAcceptance.resolve === 'function');
  await page.keyboard.press('Escape');
  await page.evaluate(() => window.viewerAcceptance.resolve());
  check('late verification cannot reopen a closed viewer', await dialog.count() === 0 && await sourceNow() === source);
  await mode('deny-neighbor');
  await trigger.press('Enter'); await image.waitFor();
  check('cached but newly denied neighbors are omitted even as thumbnails', await dialog.locator('.viewer-list li').count() === 1 && await button('下一张').count() === 0);
  await page.keyboard.press('Escape'); await dialog.waitFor({ state: 'detached' });
  await mode('allow');
  await selectMarkdownDisplay(page, '阅读预览');
  await page.setViewportSize({ width: 560, height: 740 });
  await page.evaluate(() => { document.documentElement.dataset.theme = 'light'; });
  await page.locator('.markdown-preview-body .managed-resource-image').first().scrollIntoViewIfNeeded();
  await trigger.click(); await image.waitFor();
  await dialog.locator('.viewer-rotate-right[aria-disabled="false"]').waitFor();
  check('reading mode opens the same image and fit mode stays within the narrow viewport', await dialog.evaluate(node => node.getBoundingClientRect().width === innerWidth) && await image.evaluate(node => node.getBoundingClientRect().width <= innerWidth));
  await screenshot('image-viewer-reading-light-560');
  await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' });
  await screenshot('image-viewer-forced-colors');
  await page.keyboard.press('Escape');
  await selectMarkdownDisplay(page, '源码');
  const url = await page.evaluate(() => window.viewerAcceptance.urls.at(-1));
  await page.waitForFunction(url => window.viewerAcceptance.releases.includes(url), url);
  check('source mode releases the inline image Blob and never changes Markdown', await sourceNow() === source && await dialog.count() === 0);
}
