export async function checkLibraryTree(page, check, shot) {
  await page.evaluate(async () => {
    const { store, repo } = window.editorAcceptance;
    const active = repo.records.get(store.getState().active.id);
    const folder = (name, parentId = null) => {
      const id = crypto.randomUUID(); repo.folders.set(id, { id, name, projectId: null, parentId }); return id;
    };
    const parent = folder('研究材料');
    const child = folder('第二轮', parent);
    const empty = folder('空目录');
    for (let i = 0; i <= 31; i++) {
      const id = crypto.randomUUID();
      repo.records.set(id, { ...active, id, title: i ? `记录 ${i}` : '深层命中 Needle', plainText: '',
        updatedAt: i ? active.updatedAt : '2026-01-01T00:00:00.000Z' });
      repo.organization.set(id, { folderId: child, favorite: false });
    }
    const listPage = repo.listPage.bind(repo);
    const calls = [];
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    repo.listPage = async (filter, cursor) => {
      calls.push([filter, cursor]);
      if (filter.folderId === empty && calls.filter(([call]) => call.folderId === empty).length === 1) {
        await gate;
        throw Error('synthetic branch failure');
      }
      if (filter.folderId === child && cursor && calls.filter(([call, next]) => call.folderId === child && next).length === 1) {
        throw Error('synthetic next-page failure');
      }
      return listPage(filter, cursor);
    };
    window.libraryTreeEvidence = { calls, child, empty, release, session: store.getState().session };
    await store.getState().refreshFolders();
  });

  const toggle = page.getByRole('button', { name: '目录视图' });
  await toggle.click();
  const tree = page.getByRole('region', { name: '项目文档树' });
  const parent = tree.getByRole('button', { name: '研究材料', exact: true });
  const empty = tree.getByRole('button', { name: '空目录', exact: true });
  await parent.waitFor();
  check('collapsed folders make no branch requests', await page.evaluate(() => !window.libraryTreeEvidence.calls.some(([filter]) => filter.folderId !== undefined)));
  await empty.press('ArrowRight');
  const emptyBranch = tree.getByRole('group', { name: '空目录', exact: true });
  await emptyBranch.getByRole('status').waitFor();
  check('pending branch does not claim to be empty', await emptyBranch.getByText('暂无文档').count() === 0);
  await page.evaluate(() => window.libraryTreeEvidence.release());
  await emptyBranch.getByRole('alert').waitFor();
  check('failure remains local to the expanded branch', await parent.getAttribute('aria-expanded') === 'false');
  await emptyBranch.getByRole('button', { name: '重试目录' }).click();
  await emptyBranch.getByText('暂无文档', { exact: true }).waitFor();
  check('retry reads the original folder page only', await page.evaluate(() => {
    const { calls, empty } = window.libraryTreeEvidence;
    return calls.filter(([filter, cursor]) => filter.folderId === empty && cursor === null).length === 2;
  }));
  await parent.press('ArrowRight');
  const child = tree.getByRole('button', { name: '第二轮', exact: true });
  await child.waitFor();
  await parent.press('ArrowRight');
  check('Right enters the expanded folder and Left returns to its parent', await child.evaluate(node => node === document.activeElement));
  await child.press('ArrowLeft');
  check('Left moves focus without opening a document', await parent.evaluate(node => node === document.activeElement));
  await parent.press('ArrowLeft');

  const search = page.getByRole('textbox', { name: '搜索笔记' });
  await search.fill('Needle');
  await page.getByRole('button', { name: '定位 深层命中 Needle' }).click();
  const branch = tree.getByRole('group', { name: '第二轮', exact: true });
  const pinned = branch.getByRole('button', { name: /深层命中 Needle/ });
  await pinned.waitFor();
  check('location opens collapsed ancestors and focuses the exact target', await pinned.evaluate(node => node === document.activeElement));
  await shot('library-tree-located');
  const more = branch.getByRole('button', { name: '加载更多目录文档' });
  await more.click();
  await branch.getByRole('alert').waitFor();
  check('next-page failure preserves the loaded rows', await pinned.count() === 1 && await branch.getByRole('button', { name: /^记录 / }).count() === 30);
  await branch.getByRole('button', { name: '重试目录' }).click();
  await branch.getByRole('button', { name: /^记录 / }).nth(30).waitFor();
  check('branch paging keeps an off-page target unique', await pinned.count() === 1 && await branch.getByRole('button', { name: /^记录 / }).count() === 31);
  check('retry keeps the failed continuation cursor', await page.evaluate(() => {
    const { calls, child } = window.libraryTreeEvidence;
    const cursors = calls.filter(([filter, cursor]) => filter.folderId === child && cursor).map(([, cursor]) => cursor);
    return cursors.length === 2 && JSON.stringify(cursors[0]) === JSON.stringify(cursors[1]);
  }));
  check('all tree operations keep the original editor session', await page.evaluate(() => window.libraryTreeEvidence.session === window.editorAcceptance.store.getState().session));
  await page.setViewportSize({ width: 760, height: 860 });
  const showNavigation = page.getByRole('button', { name: '显示导航', exact: true });
  if (await showNavigation.isVisible()) await showNavigation.click();
  await shot('library-tree-narrow');
  await page.setViewportSize({ width: 1440, height: 900 });
  if (await showNavigation.isVisible()) await showNavigation.click();

  await page.evaluate(() => window.editorAcceptance.store.getState().setProjectId(crypto.randomUUID()));
  await page.getByRole('region', { name: '笔记列表' }).waitFor();
  check('tree preference and branch rows are scoped to the selected project', await toggle.getAttribute('aria-pressed') === 'false' && await tree.count() === 0);
  await page.evaluate(() => window.editorAcceptance.store.getState().setProjectId(null));
  await tree.waitFor();
  await toggle.click();
  await page.getByRole('region', { name: '笔记列表' }).waitFor();
  check('current project can return to the default list', await toggle.getAttribute('aria-pressed') === 'false');
}
