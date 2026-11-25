import assert from 'node:assert/strict';

export async function checkLibrarySearchState(page, check, shot) {
  const search = page.getByRole('textbox', { name: '搜索笔记' });
  const list = page.getByRole('region', { name: '笔记列表' });
  const tree = page.getByRole('region', { name: '项目文档树' });
  const searchClear = page.getByRole('button', { name: '清空文档搜索' });
  const row = name => page.getByRole('button', { name, exact: true });
  const waitFocus = locator => locator.evaluate(node => node === document.activeElement);
  await search.waitFor();
  await page.evaluate(async () => {
    const { store, repo } = window.editorAcceptance;
    const original = repo.listPage.bind(repo);
    const note = repo.records.get(store.getState().active.id);
    const folderId = crypto.randomUUID();
    repo.folders.set(folderId, { id: folderId, projectId: null, name: '搜索回归目录', parentId: null });
    for (let i = 0; i < 35; i++) {
      const id = crypto.randomUUID();
      repo.records.set(id, { ...note, id, title: `项目命中 ${i}`, plainText: '检索词',
        updatedAt: new Date(Date.UTC(2026, 0, 1, 0, 0, i)).toISOString() });
      repo.organization.set(id, { folderId, favorite: i === 0 });
    }
    const state = window.searchEvidence = { calls: [], pending: [], noteId: note.id, session: store.getState().session, project: crypto.randomUUID() };
    repo.listPage = async (filter, cursor) => {
      if (filter.query) state.calls.push({ filter, cursor });
      if (!filter.query.startsWith('等待')) return original(filter, cursor);
      return new Promise((resolve, reject) => state.pending.push({ resolve, reject }));
    };
    await store.getState().refreshFolders();
  });
  await row('目录视图').click();
  await row('搜索回归目录').click();
  const prior = tree.getByRole('button', { name: '项目命中 20', exact: true });
  await prior.focus();
  const scroll = await tree.evaluate(node => { node.scrollTop = 360; return node.scrollTop; });
  assert.ok(scroll > 0, 'tree fixture overflows');
  await page.keyboard.press('Control+k');
  check('Ctrl+K focuses project search from a tree row', await waitFocus(search));
  await search.fill('检索词');
  await list.getByRole('button', { name: '加载更多笔记' }).click();
  await list.getByText('已到末页 · 本次已加载 35 条', { exact: true }).waitFor();
  check('project search uses the scoped continuation cursor', await page.evaluate(() => {
    const calls = window.searchEvidence.calls.filter(call => call.filter.query === '检索词');
    return calls.length === 2 && calls.every(call => call.filter.projectId === null) && !!calls[1].cursor;
  }));
  await shot('search-independent-results');
  await searchClear.click();
  check('clear restores the expanded branch, its scroll and the previously focused row',
    await tree.isVisible() && await waitFocus(prior) && await tree.evaluate(node => node.scrollTop) === scroll);
  await shot('search-restored-tree');
  await page.keyboard.press('Control+k');
  await search.dispatchEvent('compositionstart', { data: '' });
  await search.fill('等待组字');
  await search.press('Enter');
  await search.press('Escape');
  await page.waitForTimeout(230);
  check('composition Enter/Esc preserve input without querying or opening a note',
    await search.inputValue() === '等待组字' && await tree.isVisible() && await page.evaluate(() => {
      const { calls, session } = window.searchEvidence;
      return !calls.some(call => call.filter.query === '等待组字') && session === window.editorAcceptance.store.getState().session;
    }));
  await search.dispatchEvent('compositionend', { data: '等待组字' });
  await page.waitForFunction(() => window.searchEvidence.pending.length === 1);
  await search.fill('检索词');
  await list.getByRole('button', { name: /^项目命中 / }).first().waitFor();
  await page.evaluate(async () => {
    const { repo } = window.editorAcceptance;
    const pageToReplay = await repo.listPage({ query: '检索词', view: 'notes', projectId: null });
    window.searchEvidence.stale = { items: [{ ...pageToReplay.items[0], title: '旧查询错误回填' }], nextCursor: null };
    window.searchEvidence.pending[0].resolve(window.searchEvidence.stale);
  });
  const stale = row('旧查询错误回填');
  check('a previous keyword cannot replace current results', await stale.count() === 0);
  await page.getByRole('checkbox', { name: '仅收藏' }).check();
  await list.getByText('已到末页 · 本次已加载 1 条', { exact: true }).waitFor();
  check('favorites intersect the current project search', await row('项目命中 0').isVisible());
  await page.getByRole('checkbox', { name: '仅收藏' }).uncheck();
  await search.fill('等待退出');
  await page.waitForFunction(() => window.searchEvidence.pending.length === 2);
  await search.press('Escape');
  await page.evaluate(() => window.searchEvidence.pending[1].reject(new Error('late search failure')));
  check('exiting a pending search restores browsing and drops late errors', await tree.isVisible() &&
    await search.inputValue() === '' && !(await page.getByText('文档搜索失败，请重试。').count()));
  await search.fill('等待项目');
  await page.waitForFunction(() => window.searchEvidence.pending.length === 3);
  await page.evaluate(async () => {
    const { pending, stale, project } = window.searchEvidence;
    await window.editorAcceptance.store.getState().setProjectId(project);
    pending[2].resolve(stale);
  });
  check('project switch clears the old query and ignores its late results', await search.inputValue() === '' && await stale.count() === 0);
  await page.evaluate(() => window.editorAcceptance.store.setState({ projectId: undefined }));
  await search.fill('范围未解析');
  await list.getByText('项目范围尚未就绪。').waitFor();
  await page.waitForTimeout(230);
  check('unresolved project never submits an unscoped search', await page.evaluate(() =>
    !window.searchEvidence.calls.some(call => call.filter.query === '范围未解析')));
  await page.evaluate(async () => {
    const { store, repo } = window.editorAcceptance;
    await store.getState().setProjectId(null);
    const id = crypto.randomUUID();
    repo.records.set(id, { ...repo.records.get(window.searchEvidence.noteId), id, title: '回收站命中', deletedAt: new Date().toISOString() });
    await store.getState().refresh();
  });
  await row('回收站').click();
  await search.fill('回收站命中');
  await list.getByRole('button', { name: '回收站命中' }).waitFor();
  check('trash keeps its own saved-record filter', await page.evaluate(() => {
    const { filter } = window.searchEvidence.calls.find(call => call.filter.query === '回收站命中');
    return filter.view === 'trash' && filter.projectId === null;
  }));
  await search.press('Escape');
  check('escaping trash search keeps trash browsing active', await search.inputValue() === '' && await row('回收站命中').isVisible());

}
