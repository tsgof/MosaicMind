import { openPageAppearance } from './page-appearance-controls.mjs';

export async function checkBackdropPresets(page, check, shot, { restart = false, exerciseRetry = false } = {}) {
  const appearance = await openPageAppearance(page);
  const summary = appearance.getByText('预设图片 · 七仙女', { exact: true });
  await summary.focus();
  await summary.press('Enter');
  const gallery = appearance.getByRole('group', { name: '七仙女背景预设' });
  const presets = gallery.getByRole('button');
  await presets.last().scrollIntoViewIfNeeded();
  await page.waitForFunction(() => {
    const images = [...document.querySelectorAll('.appearance-preset-grid img')];
    return images.length === 10 && images.every(image => image.complete && image.naturalWidth === 240);
  });
  check('ten bundled preset previews load', await presets.count() === 10);
  const first = gallery.getByRole('button', { name: '七仙女 01', exact: true });
  const last = gallery.getByRole('button', { name: '七仙女 10', exact: true });
  const document = page.locator('.markdown-document');
  const background = () => document.evaluate(node => node.style.getPropertyValue('--backdrop-image'));
  const source = () => page.locator('.cm-content').evaluate(node => node.cmTile.root.view.state.doc.toString());
  if (restart) {
    check('restart restores the active preset and image', await last.getAttribute('aria-pressed') === 'true' && (await background()).startsWith('url("data:image/webp;'));
    await shot('restored-preset');
    return;
  }
  const before = await source();
  await shot('preset-gallery');
  await first.focus();
  await first.press('Enter');
  await gallery.locator('button[aria-pressed="true"][aria-label="七仙女 01"]').waitFor();
  const firstImage = await background();
  check('keyboard selection paints a bundled image', firstImage.startsWith('url("data:image/webp;'));
  if (exerciseRetry) {
    const asset = '**/backdrops/seven-fairies/10.webp';
    const invalidImage = route => route.fulfill({ status: 200, contentType: 'image/webp', body: 'invalid bitmap' });
    await page.route(asset, invalidImage);
    try {
      await last.click();
      await appearance.getByRole('alert').waitFor();
      check('a corrupt preset preserves the current backdrop', (await background()) === firstImage);
    } finally {
      await page.unroute(asset, invalidImage);
    }
    await appearance.getByRole('button', { name: '重新选择' }).click();
  } else {
    await last.click();
  }
  await gallery.locator('button[aria-pressed="true"][aria-label="七仙女 10"]').waitFor();
  check('switching preset changes the rendered backdrop', (await background()) !== firstImage);
  check('choosing presets preserves Markdown source', await source() === before);
  await page.keyboard.press('Escape');
  await shot('applied-preset');
}

export async function checkBackdropPresetViewports(page, check, shot) {
  await checkBackdropPresets(page, check, shot, { exerciseRetry: true });
  await page.setViewportSize({ width: 375, height: 760 });
  await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' });
  await checkBackdropPresets(page, check, name => shot('narrow-' + name), { restart: true });
}
