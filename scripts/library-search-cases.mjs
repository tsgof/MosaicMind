export async function checkLibrarySearch(page, check, shot, negative = false) {
  const installed = await page.evaluate(async () => {
    const { store, repo } = window.editorAcceptance;
    const active = repo.records.get(store.getState().active.id);
    const folder = (name, parentId = null) => {
      const id = crypto.randomUUID(); repo.folders.set(id, { id, projectId: null, name, parentId }); return id;
    };
    const parent = folder('现场研究');
    const seed = (folderId, searchMatch, excerpt) => {
      const id = crypto.randomUUID();
      repo.records.set(id, { ...active, id, title: '同名访谈', excerpt, plainText: `${excerpt} Needle`, searchMatch });
      repo.organization.set(id, { folderId, favorite: false });
      return id;
    };
    seed(folder('一轮', parent), { kind: 'body', preview: '简短的 Needle 记录' }, '简短的 Needle 记录');
    const branch = folder('二轮', parent);
    const deep = seed(branch, { kind: 'body' }, '不相关的开头');
    repo.records.get(deep).updatedAt = '2026-01-01T00:00:00.000Z';
    for (let i = 0; i < 31; i++) {
      const id = crypto.randomUUID();
      repo.records.set(id, { ...active, id, title: `目录夹具 ${i}`, plainText: '' });
      repo.organization.set(id, { folderId: branch, favorite: false });
    }
    window.libraryCreateCalls = [];
    repo.create = async (draft, id, target) => {
      window.libraryCreateCalls.push({ draft, id, target });
      if (repo.records.has(id)) return repo.records.get(id);
      const note = { ...active, ...draft, id, plainText: '', excerpt: '' };
      repo.records.set(id, note);
      repo.organization.set(id, { folderId: target.folderId, favorite: false });
      throw new Error('synthetic lost response after commit');
    };
    window.libraryFixture = { branch, deep, parent };
    window.sidebarSearchSession = store.getState().session;
    await Promise.all([store.getState().refresh(), store.getState().refreshFolders()]);
    return deep;
  });
  const search = page.getByRole('textbox', { name: '搜索笔记' });
  await search.fill('Needle');
  const list = page.getByRole('region', { name: '笔记列表' });
  const deep = list.getByRole('button', { name: '同名访谈' }).filter({ hasText: '现场研究 / 二轮 · 正文匹配' });
  await deep.waitFor();
  if (negative) await page.addStyleTag({ content: '.note-list-item .library-search-details { display: none; }' });
  check('same-title results show two distinct folder paths and verified evidence',
    await list.getByText('现场研究 / 一轮 · 简短的 Needle 记录', { exact: true }).isVisible() &&
    await list.getByText('现场研究 / 二轮 · 正文匹配', { exact: true }).isVisible());
  check('deep hit does not show unrelated opening excerpt', !(await list.getByText('不相关的开头').count()));
  check('keyboard focus exposes the full path and match reason as a description', await deep.evaluate(node =>
    document.getElementById(node.getAttribute('aria-describedby'))?.textContent === '现场研究 / 二轮 · 正文匹配'));
  check('typing does not navigate', await page.evaluate(() => window.editorAcceptance.store.getState().session === window.sidebarSearchSession));
  await deep.focus();
  await shot('library-search-light');
  await page.getByRole('button', { name: '切换深色主题' }).click();
  await page.locator('html[data-theme="dark"]').waitFor();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await deep.focus();
  await shot('library-search-dark');
  await deep.locator('xpath=..').getByRole('button', { name: '定位 同名访谈' }).press('Enter');
  const directory = page.getByRole('region', { name: '定位目录' });
  const target = directory.getByRole('button', { name: /同名访谈/ });
  await target.waitFor();
  check('location uses the exact path and focuses the note without switching the editor',
    await directory.getByText('现场研究 / 二轮', { exact: true }).isVisible() &&
    await target.evaluate(node => document.activeElement === node) &&
    await page.evaluate(() => window.editorAcceptance.store.getState().session === window.sidebarSearchSession));
  await directory.getByRole('button', { name: '加载更多目录文档' }).click();
  await directory.getByRole('button', { name: '加载更多目录文档' }).waitFor({ state: 'detached' });
  check('cursor paging does not duplicate the pinned target', await target.count() === 1 &&
    await directory.getByRole('button', { name: /^目录夹具 / }).count() === 31);
  await shot('library-located');
  await page.getByRole('button', { name: '在此新建' }).click();
  const dialog = page.getByRole('dialog', { name: '新建文档' });
  const name = () => dialog.getByRole('textbox', { name: '文档名称' });
  await name().fill('后续方案');
  await page.evaluate(() => { const { repo } = window.editorAcceptance; const { deep, parent } = window.libraryFixture; repo.organization.set(deep, { folderId: parent, favorite: false }); });
  await dialog.getByRole('button', { name: '创建文档' }).click();
  await dialog.getByRole('alert').filter({ hasText: /目标目录已变化/ }).waitFor();
  check('a moved target rejects stale placement before any write', await page.evaluate(() => window.libraryCreateCalls.length === 0));
  await dialog.getByRole('button', { name: '取消' }).click();
  await page.evaluate(() => { const { repo } = window.editorAcceptance; const { deep, branch } = window.libraryFixture; repo.organization.set(deep, { folderId: branch, favorite: false }); });
  await page.getByRole('button', { name: '在此新建' }).click();
  await name().fill('后续方案');
  await shot('library-create-location');
  await dialog.getByRole('button', { name: '创建文档' }).click();
  await dialog.getByRole('alert').filter({ hasText: /创建结果尚未确认/ }).waitFor();
  await dialog.getByRole('button', { name: '关闭', exact: true }).click();
  await page.getByRole('button', { name: '查看未结束的新建' }).click();
  check('a lost response keeps the original name locked', await name().inputValue() === '后续方案' && await name().getAttribute('readonly') !== null);
  await dialog.getByRole('button', { name: '重试原请求' }).click();
  await dialog.getByText('已创建：后续方案', { exact: true }).waitFor();
  check('retry reuses the exact request and creates only one note in the correct folder', await page.evaluate(() => {
    const [a, b] = window.libraryCreateCalls, { branch } = window.libraryFixture;
    const { repo, store } = window.editorAcceptance;
    return JSON.stringify(a) === JSON.stringify(b) && repo.organization.get(a.id).folderId === branch &&
      Array.from(repo.records.values()).filter(note => note.title === '后续方案').length === 1 && store.getState().folderId === undefined;
  }));
  await dialog.getByRole('button', { name: '在目录中查看' }).click();
  await directory.getByRole('button', { name: /后续方案/ }).waitFor();
  check('confirmed creation can be located without replacing the current editor', await page.evaluate(() =>
    window.editorAcceptance.store.getState().session === window.sidebarSearchSession));
  await search.fill('Needle');
  await deep.press('Enter');
  await page.waitForFunction(id => window.editorAcceptance.store.getState().active?.id === id, installed);
  check('Enter opens the exact selected note ID', await page.evaluate(id => window.editorAcceptance.store.getState().active?.id === id, installed));
  await page.evaluate(() => window.editorAcceptance.store.getState().setProjectId(crypto.randomUUID()));
  await deep.waitFor({ state: 'detached' });
  check('switching project removes old results', !(await list.getByRole('button', { name: '同名访谈' }).count()));
}
