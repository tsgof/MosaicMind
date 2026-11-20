import { selectMarkdownDisplay } from './select-markdown-display.mjs';

export async function checkManagedImageViewer(page, check, screenshot) {
  if (process.argv.includes('--image-viewer-authorization-negative-control')) {
    await page.route('**/src/editor/ManagedImageViewer.tsx', async route => {
      const response = await route.fetch(), body = await response.text();
      const call = /verifyManagedImage\(noteId, id\)/u;
      if (!call.test(body)) throw new Error('Failed to inject missing native authorization check');
      await route.fulfill({ response, body: body.replace(call, 'Promise.resolve()') });
    });
    await page.reload();
    await page.getByRole('textbox', { name: '笔记正文' }).waitFor();
  }
  const source = await page.evaluate(() => {
    const a = window.editorAcceptance, view = a.view(), noteId = a.store.getState().session.noteId;
    const id = crypto.randomUUID(), missing = crypto.randomUUID(), canvas = document.createElement('canvas');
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
      if (params.noteId !== noteId || params.id !== id) throw new Error('资源缺失或未获此文档关联授权');
      if (cmd === 'read_document_resource') return { bytes, mime: 'image/png', name: '合成大图.png' };
      if (cmd !== 'verify_document_resource') throw new Error('Unexpected command: ' + cmd);
      state.verified++;
      if (state.mode === 'deny') throw new Error('此文档的关联授权已撤销');
      if (state.mode === 'delay') await new Promise(done => { state.resolve = done; });
    } };
    const source = `图片查看器验收\n\n${'正文\n\n'.repeat(15)}![合成大图](mosaicmind-resource:${id})\n\n![没有授权的图片](mosaicmind-resource:${missing})\n\n末尾  \n`;
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: source } });
    return source;
  });
  const sourceNow = () => page.evaluate(() => window.editorAcceptance.store.getState().draft.content.source);
  const button = name => page.getByRole('button', { name, exact: true });
  const trigger = button('查看图片：合成大图'), missing = button('查看图片：没有授权的图片');
  const dialog = page.getByRole('dialog', { name: '查看图片', exact: true });
  const image = dialog.getByRole('img', { name: '合成大图' });
  const region = dialog.getByRole('region', { name: '图片查看区域' });
  const preview = page.locator('.markdown-preview-pane');
  const scroll = () => preview.evaluate(node => node.scrollTop);
  const mode = value => page.evaluate(value => { window.viewerAcceptance.mode = value; }, value);
  await selectMarkdownDisplay(page, '分栏');
  await page.locator('.markdown-preview-body .managed-resource-image').first().scrollIntoViewIfNeeded();
  await trigger.scrollIntoViewIfNeeded();
  await screenshot('image-viewer-before-dark');
  const before = await scroll();
  await trigger.press('Enter');
  await image.waitFor(); await image.evaluate(node => node.decode());
  check('keyboard opens only the authorized image at its natural size', await image.evaluate(node => node.naturalWidth === 1280 && node.naturalHeight === 640));
  check('opening viewer keeps the document read-only and close button focused', await sourceNow() === source && await button('关闭').evaluate(node => node === document.activeElement));
  await screenshot('image-viewer-fit-dark');
  await page.keyboard.press('Shift+Tab');
  check('keyboard focus wraps inside the modal', await region.evaluate(node => node === document.activeElement));
  await button('200%').press('Enter');
  check('200% uses original pixels and scrolls in both directions', await region.evaluate(node => node.scrollWidth >= 2560 && node.scrollHeight >= 1280));
  await screenshot('image-viewer-200-dark');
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

  await mode('delay');
  await trigger.press('Enter'); await dialog.getByRole('status').waitFor();
  await page.waitForFunction(() => typeof window.viewerAcceptance.resolve === 'function');
  await page.keyboard.press('Escape');
  await page.evaluate(() => window.viewerAcceptance.resolve());
  check('late verification cannot reopen a closed viewer', await dialog.count() === 0 && await sourceNow() === source);
  await mode('allow');
  await selectMarkdownDisplay(page, '阅读预览');
  await page.setViewportSize({ width: 560, height: 740 });
  await page.evaluate(() => { document.documentElement.dataset.theme = 'light'; });
  await page.locator('.markdown-preview-body .managed-resource-image').first().scrollIntoViewIfNeeded();
  await trigger.click(); await image.waitFor();
  check('reading mode opens the same image and fit mode stays within the narrow viewport', await dialog.evaluate(node => node.getBoundingClientRect().width <= innerWidth - 20) && await region.evaluate(node => node.scrollWidth <= node.clientWidth + 1));
  await screenshot('image-viewer-reading-light-560');
  await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' });
  await screenshot('image-viewer-forced-colors');
  await page.keyboard.press('Escape');
  await selectMarkdownDisplay(page, '源码');
  const url = await page.evaluate(() => window.viewerAcceptance.urls.at(-1));
  await page.waitForFunction(url => window.viewerAcceptance.releases.includes(url), url);
  check('source mode releases the inline image Blob and never changes Markdown', await sourceNow() === source && await dialog.count() === 0);
}
