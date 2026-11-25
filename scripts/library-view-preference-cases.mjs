export async function checkLibraryViewPreference(page, check, shot, negativeControl) {
  const toggle = page.getByRole('button', { name: '目录视图', exact: true });
  const tree = page.getByRole('region', { name: '项目文档树' });
  const rows = page.getByRole('region', { name: '笔记列表' });
  const search = page.getByRole('textbox', { name: '搜索笔记' });
  const project = await page.evaluate(() => crypto.randomUUID());
  const select = projectId => page.evaluate(id => window.editorAcceptance.store.getState().setProjectId(id), projectId);
  const isPressed = async value => (await toggle.getAttribute('aria-pressed')) === value;
  await rows.waitFor();
  check('unconfigured scope defaults to the list', await isPressed('false'));

  if (negativeControl) {
    await page.evaluate(() => {
      Storage.prototype.setItem = () => { throw new DOMException('Synthetic storage denial', 'SecurityError'); };
    });
  }
  await toggle.press('Space');
  await tree.waitFor();
  check('keyboard enables the directory view', await isPressed('true'));
  await select(project);
  await rows.waitFor();
  check('opting in does not change another project', await isPressed('false'));
  await toggle.click();
  await tree.waitFor();
  await select(null);
  await search.fill('Not persisted');
  await page.reload();
  await toggle.waitFor();
  check('opt-in survives reload', await isPressed('true') && await tree.isVisible());
  check('search remains transient', await search.inputValue() === '');
  await shot('library-preference-reopened');

  await select(project);
  await tree.waitFor();
  check('second project restores its own opt-in', await isPressed('true'));
  await select(null);
  await toggle.press('Space');
  await rows.waitFor();
  await page.reload();
  await rows.waitFor();
  check('explicit fallback stays in the list after reload', await isPressed('false'));
  await page.setViewportSize({ width: 760, height: 860 });
  await select(project);
  await page.keyboard.press('Control+k');
  await page.getByRole('dialog', { name: '文档库', exact: true }).waitFor();
  await tree.waitFor();
  check('fallback in one scope does not clear the other or change drawer behavior', await isPressed('true'));
  await shot('library-preference-drawer');
}
