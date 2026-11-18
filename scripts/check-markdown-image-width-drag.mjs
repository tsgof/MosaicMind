import assert from 'node:assert/strict';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';

export async function startImageWidthDrag(page, delta) {
  const handle = page.locator('.markdown-preview-body .preview-image-width-handle').first();
  await handle.scrollIntoViewIfNeeded();
  const box = await handle.boundingBox();
  assert.ok(box, 'visible resize handle');
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + delta, y, { steps: 4 });
}

export async function checkMarkdownImageWidthDrag({ page, img, source, fixture, check, screenshot }) {
  const button = name => page.getByRole('button', { name, exact: true });
  const handle = page.locator('.markdown-preview-body .preview-image-width-handle');
  const pixels = () => img.evaluate(n => [n.getBoundingClientRect().width, n.getBoundingClientRect().height]);
  const selectWidth = (width) => page.waitForFunction(width => Math.abs((document.querySelector('.markdown-preview-body img')?.getBoundingClientRect().width ?? 0) - width) <= 1, width);
  const version = () => page.evaluate(() => window.editorAcceptance.store.getState().session.localVersion);
  const initial = Math.round((await pixels())[0]), target = initial - 64;
  const before = await version();

  await startImageWidthDrag(page, -2);
  await page.mouse.up();
  check('small pointer movement is not an edit', await source() === fixture.source && await version() === before);

  await startImageWidthDrag(page, -64);
  check('drag shows the new width and ratio before any draft write', (await pixels()).every((size, i) => Math.abs(size - (i ? target / 2 : target)) <= 1));
  check('pointer moves leave authoritative source and version unchanged', await source() === fixture.source && await version() === before);
  await screenshot('image-width-drag');
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await selectWidth(initial);
  check('Escape cancels without committing on subsequent release', await source() === fixture.source && await version() === before);

  await startImageWidthDrag(page, -64);
  await handle.dispatchEvent('pointercancel', { pointerId: 1 });
  await page.mouse.up();
  await selectWidth(initial);
  check('pointer cancellation rolls back live dimensions and draft', await source() === fixture.source && await version() === before);

  await startImageWidthDrag(page, -64);
  await page.mouse.up();
  const applied = fixture.source.replace(fixture.image, `:image[${fixture.image}]{width="${target}px" align="inline"}`);
  await page.waitForFunction(expected => window.editorAcceptance.store.getState().draft.content.source === expected, applied);
  await selectWidth(target);
  check('release commits exactly one edit with original image bytes/alt/title unchanged', await version() === before + 1 && await img.evaluate(n => n.naturalWidth === 640 && n.naturalHeight === 320));
  await button('撤销编辑').click();
  await selectWidth(initial);
  check('one undo restores exact source and original image dimensions', await source() === fixture.source);

  await startImageWidthDrag(page, -64);
  await page.evaluate(() => {
    const view = window.editorAcceptance.view();
    view.dispatch({ changes: { from: view.state.doc.length, insert: '并发追加\n' } });
  });
  await page.mouse.up();
  await selectWidth(initial);
  check('stale drag cannot overwrite an edit during pointer capture', await source() === fixture.source + '并发追加\n');
  await button('撤销编辑').click();
  await handle.waitFor({ state: 'visible' });

  await startImageWidthDrag(page, -64);
  await page.evaluate(() => {
    const dialog = document.createElement('dialog');
    dialog.id = 'acceptance-modal';
    document.body.append(dialog);
    dialog.showModal();
  });
  await page.mouse.up();
  await page.evaluate(() => { const dialog = document.querySelector('#acceptance-modal'); dialog.close(); dialog.remove(); });
  await selectWidth(initial);
  check('a modal appearing during drag prevents writes', await source() === fixture.source);

  await startImageWidthDrag(page, -64);
  await page.locator('.cm-content').evaluate(node => node.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true })));
  await page.mouse.up();
  await page.locator('.cm-content').evaluate(node => node.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true })));
  await selectWidth(initial);
  check('composition starting during drag rolls back without a write', await source() === fixture.source);

  await selectMarkdownDisplay(page, '阅读预览');
  check('reading never exposes the drag shortcut', await handle.count() === 0);
  await selectMarkdownDisplay(page, '分栏');
  await handle.waitFor();
}
