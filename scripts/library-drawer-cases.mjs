export async function checkLibraryDrawer(page, check, shot, negative = false) {
  const nav = page.locator('button[aria-controls="workspace-navigation"]');
  const drawer = page.getByRole('dialog', { name: '文档库', exact: true });
  const close = drawer.getByRole('button', { name: '关闭文档库' });
  const waitClosed = async () => {
    await drawer.waitFor({ state: 'hidden' });
    await page.waitForFunction(() => document.activeElement?.getAttribute('aria-controls') === 'workspace-navigation');
  };
  await page.setViewportSize({ width: 760, height: 860 });
  await nav.click();
  await drawer.waitFor();
  check('narrow navigation opens a native modal and focuses close', await drawer.evaluate(node => node.matches(':modal')) &&
    await close.evaluate(node => document.activeElement === node));
  if (negative) await drawer.evaluate(node => { node.close(); node.show(); });
  check('background controls cannot receive programmatic focus', await nav.evaluate(node => {
    node.focus(); return document.activeElement !== node;
  }));
  await drawer.getByRole('button', { name: '新建笔记', exact: true }).focus();
  await page.keyboard.press('Shift+Tab');
  check('Shift+Tab wraps inside the drawer', await drawer.evaluate(node => node.contains(document.activeElement) &&
    document.activeElement.getAttribute('aria-label') === '工作台设置：主题与纸面'));
  await page.keyboard.press('Tab');
  check('Tab wraps to the first drawer action', await drawer.getByRole('button', { name: '新建笔记', exact: true }).evaluate(node => document.activeElement === node));
  await page.keyboard.press('Control+k');
  const search = drawer.getByRole('textbox', { name: '搜索笔记' });
  check('Ctrl+K focuses the existing search within the drawer', await search.evaluate(node => document.activeElement === node));
  await search.dispatchEvent('compositionstart', { data: '测' });
  await page.keyboard.press('Escape');
  check('Escape does not dismiss active composition', await drawer.isVisible());
  await search.dispatchEvent('compositionend', { data: '' });
  await shot('library-drawer');
  await page.keyboard.press('Escape');
  await waitClosed();
  check('Escape restores focus to the navigation trigger', true);

  await nav.click();
  await drawer.getByRole('button', { name: '新建文件夹' }).click();
  const nested = page.getByRole('dialog', { name: '新建文件夹' });
  await nested.waitFor();
  await page.keyboard.press('Escape');
  await nested.waitFor({ state: 'hidden' });
  check('nested dialog dismissal does not dismiss the drawer', await drawer.isVisible());
  await close.click();
  await waitClosed();
  check('the close button restores navigation focus', true);

  await nav.click();
  await drawer.waitFor();
  const theme = await page.locator('html').getAttribute('data-theme');
  const themeButton = await page.locator('.topbar button[aria-label*="主题"]').last().boundingBox();
  await page.mouse.click(themeButton.x + themeButton.width / 2, themeButton.y + themeButton.height / 2);
  await waitClosed();
  check('backdrop click closes the drawer without activating the background',
    await nav.getAttribute('aria-expanded') === 'false' && await page.locator('html').getAttribute('data-theme') === theme);
}

export async function checkLibraryDrawerSave(page, check, shot) {
  const nav = page.locator('button[aria-controls="workspace-navigation"]');
  const drawer = page.getByRole('dialog', { name: '文档库', exact: true });
  const target = drawer.getByRole('button', { name: '另一篇合成文档', exact: true });
  await page.evaluate(() => {
    const { store } = window.editorAcceptance;
    window.originalDrawerSession = store.getState().session;
    store.getState().edit({ ...store.getState().draft, title: '抽屉回归：未提交草稿' });
    window.failNoteSave = true;
  });
  await nav.click();
  const search = drawer.getByRole('textbox', { name: '搜索笔记' });
  await search.fill('另一篇合成文档');
  await drawer.getByRole('region', { name: '笔记列表' }).getByText('项目文档搜索', { exact: false }).waitFor();
  await target.click();
  await drawer.getByRole('alert').waitFor();
  check('failed save keeps the search, drawer and original draft open', await search.inputValue() === '另一篇合成文档' && await page.evaluate(() => {
    const { session, draft } = window.editorAcceptance.store.getState();
    return session === window.originalDrawerSession && draft.title === '抽屉回归：未提交草稿';
  }));
  await shot('library-drawer-save-failure');
  await page.evaluate(() => { window.failNoteSave = false; });
  await target.click();
  await drawer.waitFor({ state: 'hidden' });
  const selected = page.getByRole('tab', { name: /^另一篇合成文档/, selected: true });
  await selected.waitFor();
  await page.waitForFunction(() => document.activeElement?.matches('.document-tab-select[aria-selected="true"]'));
  check('successful open closes the drawer and focuses the selected document', await selected.evaluate(node => node === document.activeElement));
  await shot('library-drawer-opened-document');
  await page.getByRole('button', { name: '切换深色主题' }).click();
  await page.locator('html[data-theme="dark"]').waitFor();
  await page.setViewportSize({ width: 600, height: 780 });
  await page.emulateMedia({ reducedMotion: 'reduce', forcedColors: 'active' });
  await nav.click();
  await drawer.waitFor();
  check('search remains visible at 600px in forced colors', await drawer.getByRole('textbox', { name: '搜索笔记' }).isVisible());
  await shot('library-drawer-narrow-forced-colors');
  await page.keyboard.press('Escape');
  await page.emulateMedia({ forcedColors: 'none' });
  await nav.click();
  await drawer.waitFor();
  await shot('library-drawer-dark');
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 1440, height: 900 });
  await nav.click();
  check('wide navigation remains modeless and the editor is reachable', !(await drawer.count()) &&
    await page.locator('#workspace-navigation').isVisible());
}
