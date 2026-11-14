import path from 'node:path';

export async function verifyVectorBoxes(page, out, check) {
  const originalTheme = await page.evaluate(() => document.documentElement.dataset.theme);
  const originalPanels = await page.locator('.workspace-grid').evaluate(node => ({collapsed:node.dataset.collapsed,inspector:node.dataset.inspector}));
  const search = page.locator('.sidebar > label.search-field');
  await page.waitForFunction(
    (node) => node.dataset.vectorFrame === 'true' && node.dataset.vectorColorSurface === 'true',
    await search.elementHandle(),
  );
  check(
    'navigation search keeps its original native field and SVG surface',
    await search.evaluate(
      (node) =>
        !!node.querySelector('input') &&
        getComputedStyle(node).backgroundColor === 'rgba(0, 0, 0, 0)' &&
        getComputedStyle(node).borderTopColor === 'rgba(0, 0, 0, 0)',
    ),
  );
  const surface = search.locator(':scope > .vector-box-css-surface');
  if (process.argv.includes('--box-negative-control'))
    await surface.evaluate((node) => {
      node.style.visibility = 'hidden';
    });
  const before = await search.screenshot();
  await surface.evaluate((node) => {
    node.style.visibility = 'hidden';
  });
  check(
    'hiding SVG navigation surface removes pixels without native CSS fallback',
    !before.equals(await search.screenshot()),
  );
  await surface.evaluate((node) => {
    node.style.visibility = '';
  });
  await search.getByRole('textbox').focus();
  await page.waitForFunction(
    (node) => !!node.querySelector(':scope > .vector-box-css-surface filter') && node.dataset.vectorShadow === 'true',
    await search.elementHandle(),
  );
  check(
    'focus-within uses real SVG shadow primitives and suppresses CSS shadows',
    await search.evaluate(
      (node) =>
        getComputedStyle(node).boxShadow === 'none' &&
        !!node.querySelector(':scope > .vector-box-css-surface feComposite'),
    ),
  );
  const bounds = await search.boundingBox(),
    clip = { x: bounds.x - 5, y: bounds.y - 5, width: bounds.width + 10, height: bounds.height + 10 };
  const shadow = surface.locator('g').first();
  const shadowBefore = await page.screenshot({ clip });
  await shadow.evaluate((node) => {
    node.style.visibility = 'hidden';
  });
  check(
    'SVG focus shadow contributes pixels outside the search border',
    !shadowBefore.equals(await page.screenshot({ clip })),
  );
  await shadow.evaluate((node) => {
    node.style.visibility = '';
  });
  await page.screenshot({ path: path.join(out, 'container-svg-search-focus.png') });
  await search.getByRole('textbox').fill('不存在的合成检索');
  check(
    'container migration preserves actual search state',
    await page.evaluate(() => window.vectorAcceptance.store.getState().query === '不存在的合成检索'),
  );
  await search.getByRole('textbox').fill('');
  const heading = page.locator('.inspector-title');
  await page.waitForFunction((node) => node.dataset.vectorFrame === 'true', await heading.elementHandle());
  check(
    'inspector divider has SVG edges with no CSS border',
    await heading.evaluate(
      (node) =>
        getComputedStyle(node).borderBottomColor === 'rgba(0, 0, 0, 0)' &&
        [...node.querySelectorAll(':scope > .vector-box-frame line')].some(
          (line) => Number(line.getAttribute('stroke-width')) > 0,
        ),
    ),
  );
  const edge = heading.locator(':scope > .vector-box-frame');
  const edgeBefore = await heading.screenshot();
  await edge.evaluate((node) => {
    node.style.visibility = 'hidden';
  });
  check(
    'hiding SVG inspector divider removes pixels without CSS fallback',
    !edgeBefore.equals(await heading.screenshot()),
  );
  await edge.evaluate((node) => {
    node.style.visibility = '';
  });
  await page.getByRole('button', { name: '文件', exact: true }).click();
  const menu = page.getByRole('menu', { name: '文件', exact: true });
  check('file menu command is visible above workspace panels and receives pointers', await menu.locator('[role="menuitem"]').first().evaluate(node => {
    const rect=node.getBoundingClientRect();return node.contains(document.elementFromPoint(rect.left+rect.width/2,rect.top+rect.height/2));
  }));
  await page.waitForFunction((node) => node.dataset.vectorColorSurface === 'true', await menu.elementHandle());
  check(
    'file menu keeps keyboard focus on an actual command and SVG background',
    await menu.evaluate(
      (node) => node.contains(document.activeElement) && getComputedStyle(node).backgroundColor === 'rgba(0, 0, 0, 0)',
    ),
  );
  const menuPaint = menu.locator(':scope > .vector-box-css-surface');
  const menuBefore = await menu.screenshot();
  await menuPaint.evaluate((node) => {
    node.style.visibility = 'hidden';
  });
  check('hiding SVG file menu background removes visible pixels', !menuBefore.equals(await menu.screenshot()));
  await menuPaint.evaluate((node) => {
    node.style.visibility = '';
  });
  await page.keyboard.press('End');
  await page.waitForFunction(node => Number.parseFloat(node.querySelector(':scope > .vector-box-css-surface').style.top) === node.scrollTop, await menu.elementHandle());
  check('SVG menu background follows vertical scrolling without horizontal overflow', await menu.evaluate(node => node.scrollWidth <= node.clientWidth));
  const scrolledBefore=await menu.screenshot();
  await menuPaint.evaluate(node=>{node.style.visibility='hidden';});
  check('scrolled menu still draws its background through SVG',!scrolledBefore.equals(await menu.screenshot()));
  await menuPaint.evaluate(node=>{node.style.visibility='';});
  await page.screenshot({path:path.join(out,'container-svg-menu-scrolled.png')});
  await page.keyboard.press('Home');
  check(
    'file menu Home reaches the original first command',
    await menu.evaluate((node) => node.querySelector('[role="menuitem"]') === document.activeElement),
  );
  await page.screenshot({ path: path.join(out, 'container-svg-menu.png') });
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: /切换.*主题/ }).click();
  await page.screenshot({ path: path.join(out, 'container-svg-light.png') });
  await page.emulateMedia({ forcedColors: 'active' });
  await search.getByRole('textbox').focus();
  check(
    'high contrast container uses system SVG strokes',
    await heading
      .locator(':scope > .vector-box-frame line')
      .last()
      .evaluate((node) => getComputedStyle(node).stroke !== 'none'),
  );
  await page.screenshot({ path: path.join(out, 'container-svg-contrast.png') });
  await page.emulateMedia({ forcedColors: 'none' });
  await page.setViewportSize({ width: 800, height: 700 });
  await page.evaluate(() => {
    document.documentElement.style.zoom = '1.5';
  });
  check(
    'container SVG does not widen the narrow app layout',
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  );
  await page.screenshot({ path: path.join(out, 'container-svg-narrow.png') });
  await page.evaluate(() => {
    document.documentElement.style.zoom = '';
  });
  await page.setViewportSize({ width: 1440, height: 950 });
  if (originalPanels.collapsed === 'false') await page.getByRole('button',{name:'显示导航',exact:true}).click();
  if (originalPanels.inspector === 'true') await page.getByRole('button',{name:'显示检视器',exact:true}).click();
  if ((await page.evaluate(() => document.documentElement.dataset.theme)) !== originalTheme)
    await page.getByRole('button', { name: /切换.*主题/ }).click();
}
