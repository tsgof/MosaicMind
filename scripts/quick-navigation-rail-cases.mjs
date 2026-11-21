export async function checkNavigationRail(page, check, shot) {
  const rail = page.locator('.quick-navigation'), list = rail.locator('.quick-navigation-items');
  const button = name => page.getByRole('button', { name, exact: true });
  const source = Array.from({ length: 160 }, (_, i) => `段落 ${i + 1}：侧栏连续滚动。`).join('\n\n');
  await page.evaluate(source => {
    const view = window.editorAcceptance.view();
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: source }, selection: { anchor: 0 } });
  }, source);
  await page.waitForFunction(() => document.querySelectorAll('[data-quick-id]:enabled').length === 160);
  if (process.argv.includes('--rail-scroll-negative-control')) await page.addStyleTag({ content: '.quick-navigation-items{overflow:hidden!important}' });
  for (const theme of ['light', 'dark']) for (const height of [420, 1100]) {
    await page.setViewportSize({ width: 1360, height });
    await page.evaluate(theme => document.documentElement.dataset.theme = theme, theme);
    await page.mouse.move(1300, 20); await page.keyboard.press('Escape');
    await list.evaluate(n => n.scrollTop = 0);
    const geometry = await rail.evaluate(n => {
      const tools = n.querySelector('.quick-navigation-tools'), list = n.querySelector('.quick-navigation-items');
      const line = list.querySelector('i').getBoundingClientRect(), box = n.getBoundingClientRect();
      const host = n.closest('.markdown-document').getBoundingClientRect();
      const firstIcon = tools.querySelector('.quick-navigation-outline-toggle').getBoundingClientRect();
      const lastIcon = tools.querySelector('button:last-child').getBoundingClientRect();
      return { width: box.width, left: box.left - host.left, lineLeft: line.left - box.left, iconTop: firstIcon.top - host.top,
        scrollbar: getComputedStyle(list, '::-webkit-scrollbar').width,
        separation: list.getBoundingClientRect().top - lastIcon.bottom,
        overflow: list.scrollHeight > list.clientHeight, horizontal: list.scrollWidth > list.clientWidth,
        bottomGap: n.getBoundingClientRect().bottom - list.getBoundingClientRect().bottom };
    });
    const label = `${theme}/${height}`;
    check(`${label}: narrow rail and left-aligned marks start at the document edge`, geometry.width === 36 && Math.abs(geometry.left) < 1 && geometry.lineLeft >= 3 && geometry.lineLeft <= 5);
    check(`${label}: icons start at the document top and sidebar scrollbar is only 2px`, geometry.iconTop >= 0 && geometry.iconTop <= 5 && geometry.scrollbar === '2px' && geometry.separation >= 10 && geometry.separation <= 15);
    check(`${label}: all 160 marks use bounded vertical scrolling without pagination or footer gaps`, geometry.overflow && !geometry.horizontal && geometry.bottomGap <= 10 && await rail.locator('[data-quick-id]').count() === 160 && await rail.locator('.quick-navigation-pages').count() === 0);
    const header = await rail.locator('.quick-navigation-tools').boundingBox();
    const before = await page.evaluate(() => ({ head: window.editorAcceptance.view().state.selection.main.head, top: window.editorAcceptance.view().scrollDOM.scrollTop }));
    await list.hover({ position: { x: 12, y: 40 } }); await page.waitForTimeout(600);
    await page.mouse.wheel(0, 100000); await page.waitForTimeout(350);
    check(`${label}: real wheel reaches the last mark`, await list.evaluate(n => n.scrollTop > 0 && n.scrollHeight - n.scrollTop - n.clientHeight < 2));
    check(`${label}: scrolling keeps tools fixed and leaves body selection and scroll untouched`, Math.abs((await rail.locator('.quick-navigation-tools').boundingBox()).y - header.y) < 1 && await page.evaluate(before => window.editorAcceptance.view().state.selection.main.head === before.head && window.editorAcceptance.view().scrollDOM.scrollTop === before.top, before));
    await shot(`rail-scroll-${theme}-${height}`);
  }
  await list.evaluate(n => n.scrollTop = 0);
  const thumb = await list.evaluate(n => {
    const box = n.getBoundingClientRect();
    return { x: box.right - 1, y: box.top + n.clientHeight * n.clientHeight / n.scrollHeight / 2 };
  });
  await page.mouse.move(thumb.x, thumb.y); await page.mouse.down();
  await page.mouse.move(thumb.x, thumb.y + 120, { steps: 12 }); await page.mouse.up();
  check('the 2px native sidebar thumb remains draggable', await list.evaluate(n => n.scrollTop > 0));
  await button('查看书签').focus(); await page.keyboard.press('Tab');
  const last = rail.locator('[data-quick-id]').last();
  await last.focus();
  check('keyboard focus can reach the last mark with visible focus', await last.evaluate(n => n.matches(':focus-visible') && n.getBoundingClientRect().bottom <= n.parentElement.getBoundingClientRect().bottom + 1));
  await last.click();
  await page.waitForFunction(() => window.editorAcceptance.view().state.doc.lineAt(window.editorAcceptance.view().state.selection.main.head).text.startsWith('段落 160：'));
  check('last mark navigates to the actual final paragraph', true);
  await page.keyboard.press('Escape');
  await button('查看书签').click();
  check('bookmarks open as a standalone page without directory or rail controls', await rail.locator('.quick-navigation-tools').count() === 0 && await rail.locator('[data-quick-id]').count() === 0 && await rail.getByRole('navigation', { name: '当前文档书签' }).isVisible());
  const bookmarkHeader = await rail.locator('.markdown-outline-header').boundingBox();
  const bookmarkIcon = await button('收起书签').locator('svg').evaluate(n => n.outerHTML);
  const documentBox = await page.locator('.markdown-document').boundingBox();
  check('bookmark title touches the document top with one exit control', Math.abs(bookmarkHeader.y - documentBox.y) < 1 && await rail.locator('.markdown-outline-header button').count() === 1);
  await shot('rail-bookmarks-expanded');
  await button('收起书签').click();
  await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === '查看书签');
  check('bookmark collapse returns to the compact rail and restores trigger focus', await rail.getAttribute('data-expanded') === 'false' && await rail.locator('[data-quick-id]').count() === 160);
  await button('展开文档目录').click();
  const outlineHeader = await rail.locator('.markdown-outline-header').boundingBox();
  check('bookmarks and directory share the exact exit icon and header geometry', bookmarkIcon === await button('收起文档目录').locator('svg').evaluate(n => n.outerHTML) && Math.abs(bookmarkHeader.height - outlineHeader.height) < 1 && Math.abs(bookmarkHeader.width - outlineHeader.width) < 1);
  await button('收起文档目录').click();
  await button('查看书签').click(); await page.keyboard.press('Escape');
  check('Escape exits the bookmark page', await rail.getByRole('navigation', { name: '当前文档书签' }).count() === 0 && await rail.getAttribute('data-expanded') === 'false');
  await button('展开文档目录').press('Enter');
  check('keyboard open moves focus into the directory', await button('收起文档目录').evaluate(node => node === document.activeElement));
  await page.keyboard.press('Enter');
  check('closing the directory restores focus to its entry', await button('展开文档目录').evaluate(node => node === document.activeElement));
  check('directory switching does not restore a stale bookmark page', await rail.getByRole('navigation', { name: '当前文档书签' }).count() === 0 && await rail.getAttribute('data-expanded') === 'false');
  await page.setViewportSize({ width: 560, height: 600 });
  await button('展开快速导航').click();
  check('narrow window exposes tools and scrollable marks in the drawer', await list.isVisible() && await button('查看书签').isVisible());
  await button('查看书签').click();
  check('narrow bookmark page also hides the directory controls', await rail.locator('.quick-navigation-tools').count() === 0 && await button('收起书签').isVisible());
  await shot('rail-narrow-bookmarks'); await button('收起书签').click();
  await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === '展开快速导航');
  check('narrow bookmark exit restores focus to the visible rail entry', true);
  await button('展开快速导航').click();
  await button('展开文档目录').click();
  check('opening directory still hides the quick tools', await rail.locator('.quick-navigation-tools').count() === 0 && await button('收起文档目录').isVisible());
  await shot('rail-narrow-directory');
}
