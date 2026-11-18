import { selectMarkdownDisplay } from './select-markdown-display.mjs';
// Runs only in the workbench's verified synthetic browser and memory repository.
export async function checkMarkdownToc(page, check, screenshot) {
  const button = name => page.getByRole('button', { name, exact: true });
  const source = () => page.evaluate(() => window.editorAcceptance.store.getState().draft.content.source);
  const original = await source();
  const fixture = '# 重复标题\n\n### **子节**\n\n' + '合成段落。\n\n'.repeat(50) + '# 重复标题\n\n```md\n[toc]\n# 不应进入目录\n```\n\n末尾  \n';
  await selectMarkdownDisplay(page, '分栏');
  await page.evaluate(fixture => { const view = window.editorAcceptance.view(); view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: fixture }, selection: { anchor: 0 } }); window.tocAcceptanceView = view; }, fixture);
  const toc = page.getByRole('navigation', { name: '自动目录' });
  for (const inputMode of ['standard', 'compatible']) {
    await page.evaluate(async inputMode => window.editorAcceptance.settings.getState().change({ inputMode }), inputMode);
    await button('插入').click(); await button('自动目录').click();
    await toc.waitFor();
    await page.waitForFunction(() => !document.querySelector('.markdown-preview[aria-busy="true"]'));
    check(inputMode + ': inserting TOC preserves all existing source', (await source()) === '[toc]\n\n' + fixture);
    check(inputMode + ': only real headings enter the nested outline', await toc.locator('a').allTextContents().then(texts => JSON.stringify(texts) === JSON.stringify(['重复标题', '子节', '重复标题'])));
    check(inputMode + ': duplicate titles have distinct valid targets', await toc.evaluate(node => {
      const links = [...node.querySelectorAll('a')], article = node.closest('article');
      return new Set(links.map(link => link.hash)).size === 3 && links.every(link => article.querySelector(link.hash)) && !node.querySelector('ul > ul');
    }));
    await screenshot('toc-' + inputMode + '-dark');
    await toc.locator('a').last().click();
    check(inputMode + ': clicking a duplicate title selects the correct source', await page.evaluate(() => {
      const view = window.editorAcceptance.view(), offset = view.state.selection.main.head;
      return offset === view.state.doc.toString().lastIndexOf('# 重复标题');
    }));
    check(inputMode + ': actual preview heading scrolls into view', await page.evaluate(() => {
      const pane = document.querySelector('.markdown-preview-pane'), heading = [...pane.querySelectorAll('h1')].at(-1);
      return pane.scrollTop > 200 && heading.getBoundingClientRect().top >= pane.getBoundingClientRect().top - 2 && heading.getBoundingClientRect().top < pane.getBoundingClientRect().bottom;
    }));
    await screenshot('toc-' + inputMode + '-navigated');
    for (const mode of ['源码', '即时编辑', '分栏', '阅读预览']) {
      await button(mode).click();
      check(inputMode + ': ' + mode + ' keeps source and editor', await source() === '[toc]\n\n' + fixture && await page.evaluate(() => window.editorAcceptance.view() === window.tocAcceptanceView));
    }
    await selectMarkdownDisplay(page, '分栏');
    await button('撤销编辑').click(); check(inputMode + ': one undo restores exact source', await source() === fixture);
    await button('重做编辑').click(); check(inputMode + ': redo restores the TOC', await source() === '[toc]\n\n' + fixture);
    await button('撤销编辑').click();
    await page.evaluate(() => { window.editorAcceptance.view().dispatch({ selection: { anchor: 0 } }); });
  }
  await page.evaluate(async () => window.editorAcceptance.settings.getState().change({ inputMode: 'standard' }));
  await button('插入').click(); await button('自动目录').click(); await toc.waitFor();
  await page.evaluate(() => { const view = window.editorAcceptance.view(); view.dispatch({ changes: { from: view.state.doc.length, insert: '\n# 自动增加' } }); });
  await toc.getByRole('link', { name: '自动增加', exact: true }).waitFor(); check('headings update the TOC automatically', await toc.locator('a').count() === 4);
  const rpc = await page.evaluate(async () => {
    const { store, mcp } = window.editorAcceptance, session = store.getState().session;
    const snapshot = { projectId: null, noteId: session.noteId, sessionId: session.sessionId, localVersion: session.localVersion, expectedRevision: session.baseRevision };
    const call = (id, name, args) => mcp.handle({ jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: args } });
    const query = await call('toc-query', 'markdown_toc_query_v1', snapshot);
    const args = { ...snapshot, operationId: crypto.randomUUID(), plan: { source: session.draft.content.source, selections: [{ anchor: 0, head: 0 }], action: { kind: 'toc' }, eol: 'lf' } };
    const first = await call('toc-create', 'markdown_toc_v1', args), again = await call('toc-again', 'markdown_toc_v1', args), stale = await call('toc-stale', 'markdown_toc_v1', { ...args, operationId: crypto.randomUUID() });
    return { query: query.result.structuredContent, first: first.result.structuredContent, again: again.result.structuredContent, stale: stale.result.structuredContent };
  });
  check('MCP queries the visible fixed outline', rpc.query.entries.filter(entry => entry.kind === 'heading').length === 4 && rpc.query.entries.some(entry => entry.kind === 'toc'));
  check('MCP insertion shares domain receipt and idempotency', rpc.first.state === 'draft_applied' && JSON.stringify(rpc.first) === JSON.stringify(rpc.again));
  check('MCP rejects stale versions', rpc.stale.state === 'conflict');
  await button('撤销编辑').click(); check('MCP insertion shares UI undo', (await source()).startsWith('[toc]\n\n# 重复标题'));
  await page.evaluate(() => document.documentElement.dataset.theme = 'light');
  await selectMarkdownDisplay(page, '阅读预览'); await page.locator('.markdown-preview-pane').evaluate(node => { node.scrollTop = 0; });
  await page.waitForFunction(() => !document.querySelector('.markdown-preview[aria-busy="true"]'));
  await toc.getByRole('link', { name: '子节', exact: true }).focus(); await page.keyboard.press('Enter');
  check('keyboard TOC navigation works in reading mode', await page.evaluate(() => { const view = window.editorAcceptance.view(); return view.state.doc.lineAt(view.state.selection.main.head).text === '### **子节**' && location.hash === ''; }));
  check('reading navigation moves keyboard focus to the target heading', await page.evaluate(() => document.activeElement?.tagName === 'H3' && document.activeElement.textContent === '子节'));
  for (const width of [1280, 560]) {
    await page.setViewportSize({ width, height: 850 });
    await page.locator('.markdown-preview-pane').evaluate(node => { node.scrollTop = 0; });
    check('TOC fits reading viewport at ' + width, await toc.evaluate(node => node.scrollWidth <= node.clientWidth));
    await screenshot('toc-reading-light-' + width);
  }
  await selectMarkdownDisplay(page, '分栏');
  await page.evaluate(original => { const view = window.editorAcceptance.view(); view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: original }, selection: { anchor: 0 } }); delete window.tocAcceptanceView; document.documentElement.dataset.theme = 'dark'; }, original);
  await page.setViewportSize({ width: 1280, height: 850 });
  await page.waitForFunction(() => !document.querySelector('.markdown-preview[aria-busy="true"]'));
}
