import path from 'node:path';

export async function verifyVectorButtonFrames(page, out, check) {
  const button = page.getByRole('button', { name: '设置', exact: true });
  await button.focus();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Shift+Tab');
  await page.waitForFunction(
    () =>
      document.querySelector('[aria-label="设置"]').dataset.vectorFrame === 'true' &&
      document.querySelector('[aria-label="设置"]').matches(':focus-visible'),
  );
  await page.waitForFunction(() => document.querySelector('[aria-label="设置"] > .vector-button-frame rect'));
  check(
    'native button retains keyboard focus with SVG border and focus primitives',
    await button.evaluate(
      (node) =>
        document.activeElement === node &&
        getComputedStyle(node).outlineStyle === 'none' &&
        [...node.querySelectorAll(':scope > .vector-button-frame rect')].some(
          (rect) => Number(rect.getAttribute('x')) < 0 && rect.getBBox().width > node.clientWidth,
        ),
    ),
  );
  const box = await button.boundingBox(),
    clip = { x: Math.max(0, box.x - 6), y: Math.max(0, box.y - 6), width: box.width + 12, height: box.height + 12 };
  const layer = button.locator(':scope > .vector-button-frame');
  if (process.argv.includes('--button-frame-negative-control'))
    await layer.evaluate((node) => {
      node.style.visibility = 'hidden';
    });
  const before = await page.screenshot({ clip });
  await layer.evaluate((node) => {
    node.style.visibility = 'hidden';
  });
  check(
    'hiding SVG button frame removes focus pixels without native CSS fallback',
    !before.equals(await page.screenshot({ clip })),
  );
  await layer.evaluate((node) => {
    node.style.visibility = '';
  });
  await page.screenshot({ path: path.join(out, 'button-svg-focus.png') });
  await page.keyboard.press('Enter');
  check(
    'SVG button frame preserves the actual settings action',
    await page.getByRole('dialog', { name: '工作台设置' }).isVisible(),
  );
  const close = page.getByRole('button', { name: '关闭设置', exact: true });
  await page.waitForFunction((node) => node.dataset.vectorFrame === 'true', await close.elementHandle());
  check(
    'bordered dialog button draws a real SVG edge',
    await close.evaluate(
      (node) =>
        [...node.querySelectorAll(':scope > .vector-button-frame rect')].some(
          (rect) => Number(rect.getAttribute('stroke-width')) > 0,
        ) && getComputedStyle(node).borderTopColor === 'rgba(0, 0, 0, 0)',
    ),
  );
  check(
    'solid button background is suppressed on the native element',
    await close.evaluate(
      (node) =>
        node.dataset.vectorColorSurface === 'true' &&
        getComputedStyle(node).backgroundColor === 'rgba(0, 0, 0, 0)' &&
        !!node.querySelector(':scope > .vector-button-css-surface rect'),
    ),
  );
  await close.click();
  // A neutral application button exposes the CSS base color; selected and
  // primary buttons already have an opaque SVG state layer above that color.
  const candidate = page.getByRole('button', {name:'新建文件夹', exact:true});
  await page.waitForFunction(node => node.dataset.vectorColorSurface === 'true', await candidate.elementHandle());
  check('actual application provides a visible colored button for the SVG surface check', await candidate.evaluate(node => {
    const rect=node.querySelector(':scope > .vector-button-css-surface rect');
    return rect && !['transparent','rgba(0, 0, 0, 0)'].includes(rect.getAttribute('fill'));
  }));
  const surface = candidate.locator(':scope > .vector-button-css-surface');
  const coloredBefore = await candidate.screenshot();
  await surface.evaluate(node => {node.style.visibility='hidden';});
  check('hiding SVG solid button background removes pixels without CSS fallback', !coloredBefore.equals(await candidate.screenshot()));
  await surface.evaluate(node => {node.style.visibility='';});
  await page.emulateMedia({ forcedColors: 'active' });
  await button.focus();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Shift+Tab');
  await page.waitForFunction(() => document.querySelector('[aria-label="设置"] > .vector-button-frame rect'));
  check(
    'high contrast SVG button focus has a visible system stroke and no native outline',
    await button.evaluate(
      (node) =>
        getComputedStyle(node).outlineStyle === 'none' &&
        [...node.querySelectorAll(':scope > .vector-button-frame rect')].some(
          (rect) => getComputedStyle(rect).stroke !== 'none',
        ),
    ),
  );
  await page.screenshot({ path: path.join(out, 'button-svg-focus-contrast.png') });
  await page.emulateMedia({ forcedColors: 'none' });
}
