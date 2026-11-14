// Verify the user's floating sidebar, independently of the optional inline [toc].
export async function checkMarkdownOutline(page, check, screenshot) {
  const capture = async name => { await page.waitForTimeout(200); await screenshot(name); };
  const button = name => page.getByRole('button', { name, exact: true });
  const source = () => page.evaluate(() => window.editorAcceptance.store.getState().draft.content.source);
  const original = await source();
  const fixture = '# 开发约定\n\n' + '正文段落，用于验证真实滚动。\n\n'.repeat(24) + '## AI 可操作性与 MCP\n\n' + '中间正文段落。\n\n'.repeat(24) + '## 插件化与可扩展性\n\n' + '结尾正文。\n\n'.repeat(24);
  await page.evaluate(fixture => { const view = window.editorAcceptance.view(); view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: fixture }, selection: { anchor: 0 } }); window.outlineAcceptanceView = view; }, fixture);
  const nav = page.getByRole('navigation', { name: '当前文档目录' });
  const open = async () => { if (await button('展开文档目录').count()) await button('展开文档目录').click(); await nav.waitFor(); await page.waitForFunction(() => document.querySelector('.markdown-outline nav')?.getAttribute('aria-busy') === 'false'); };
  const active = name => nav.getByRole('button', { name, exact: true }).getAttribute('aria-current');
  await nav.waitFor();
  await page.waitForFunction(() => document.querySelector('.markdown-outline nav')?.getAttribute('aria-busy') === 'false');
  check('outline opens automatically with no [toc] or source mutation', await source() === fixture && !fixture.includes('[toc]') && await button('收起文档目录').count() === 1);
  check('all real headings are listed with hierarchy', JSON.stringify(await nav.getByRole('button').allTextContents()) === JSON.stringify(['开发约定', 'AI 可操作性与 MCP', '插件化与可扩展性']));
  check('wide layout puts a tall outline to the right of the editor', await page.locator('.markdown-outline').evaluate(node => {
    const panes = document.querySelector('.markdown-panes').getBoundingClientRect(), box = node.getBoundingClientRect();
    return box.left >= panes.right && box.width >= 220 && box.height > 400;
  }));
  await capture('outline-dark-expanded');
  for (const inputMode of ['standard', 'compatible']) {
    await page.evaluate(async mode => window.editorAcceptance.settings.getState().change({ inputMode: mode, sync: false }), inputMode);
    for (const mode of ['源码', '即时编辑', '分栏', '阅读预览']) {
      await button(mode).click(); await open();
      await nav.getByRole('button', { name: '插件化与可扩展性', exact: true }).click();
      await page.waitForFunction(() => window.editorAcceptance.view().state.doc.lineAt(window.editorAcceptance.view().state.selection.main.head).text === '## 插件化与可扩展性');
      await page.waitForFunction(() => document.querySelector('.markdown-outline [aria-current="location"]')?.textContent === '插件化与可扩展性');
      check(inputMode + '/' + mode + ': clicking a heading locates and highlights the actual target', await active('插件化与可扩展性') === 'location');
      check(inputMode + '/' + mode + ': navigation keeps source and editor', await source() === fixture && await page.evaluate(() => window.editorAcceptance.view() === window.outlineAcceptanceView));
    }
    await button('源码').click(); await open();
    await page.evaluate(() => { const view = window.editorAcceptance.view(); view.dispatch({ selection: { anchor: 0 } }); });
    await page.waitForFunction(() => document.querySelector('.markdown-outline [aria-current="location"]')?.textContent === '开发约定');
    check(inputMode + ': moving the caret updates the current item', await active('开发约定') === 'location');
    await page.evaluate(() => { const view = window.editorAcceptance.view(), input = document.querySelector('textarea.markdown-native-input'), scroller = input ?? view.scrollDOM; scroller.dispatchEvent(new WheelEvent('wheel', { bubbles: true, deltaY: 500 })); scroller.scrollTop = scroller.scrollHeight; });
    await page.waitForFunction(() => document.querySelector('.markdown-outline [aria-current="location"]')?.textContent === '插件化与可扩展性');
    check(inputMode + ': real source scrolling updates the active item', await active('插件化与可扩展性') === 'location');
    await capture('outline-' + inputMode + '-source');
  }
  await button('阅读预览').click(); await open();
  await page.locator('.markdown-preview-pane').evaluate(node => { node.scrollTop = 0; });
  await page.waitForFunction(() => document.querySelector('.markdown-outline [aria-current="location"]')?.textContent === '开发约定');
  const box = await page.locator('.markdown-outline').boundingBox();
  await page.locator('.markdown-preview-pane').evaluate(node => { node.scrollTop = node.scrollHeight; });
  await page.waitForFunction(() => document.querySelector('.markdown-outline [aria-current="location"]')?.textContent === '插件化与可扩展性');
  check('reading scroll follows the current heading while the panel stays fixed', await active('插件化与可扩展性') === 'location' && JSON.stringify(await page.locator('.markdown-outline').boundingBox()) === JSON.stringify(box));
  await capture('outline-reading-scroll');
  const before = await page.evaluate(() => ({ selection: window.editorAcceptance.view().state.selection.toJSON(), source: window.editorAcceptance.store.getState().draft.content.source }));
  await button('收起文档目录').click(); check('collapse leaves a visible reopen control', await button('展开文档目录').isVisible());
  await capture('outline-collapsed'); await button('展开文档目录').click();
  check('collapse/reopen preserves source, selection and editor', await page.evaluate(before => JSON.stringify(window.editorAcceptance.view().state.selection.toJSON()) === JSON.stringify(before.selection) && window.editorAcceptance.store.getState().draft.content.source === before.source && window.editorAcceptance.view() === window.outlineAcceptanceView, before));
  await nav.getByRole('button', { name: 'AI 可操作性与 MCP', exact: true }).focus(); await page.keyboard.press('Enter');
  check('keyboard navigation reaches the source heading and returns reading focus', await page.evaluate(() => document.activeElement?.tagName === 'H2' && document.activeElement.textContent === 'AI 可操作性与 MCP'));
  await page.evaluate(() => document.documentElement.dataset.theme = 'light');
  await page.locator('.markdown-preview-pane').evaluate(node => { node.scrollTop = 0; });
  await capture('outline-light-expanded');
  check('current item has a visible blue marker and stronger text in the light theme', await nav.evaluate(node => {
    const active = node.querySelector('[aria-current="location"]'), inactive = node.querySelector('button:not([aria-current])');
    if (!active || !inactive) return false;
    const current = getComputedStyle(active), other = getComputedStyle(inactive), rgb = current.color.match(/\d+/g).map(Number);
    return rgb[2] > rgb[0] && current.borderLeftColor === current.color && current.borderLeftColor !== other.borderLeftColor && parseFloat(current.borderLeftWidth) >= 3 && Number(current.fontWeight) > Number(other.fontWeight);
  }));
  await nav.locator('[aria-current="location"]').evaluate(node => { node.dataset.outlineMarkerWitness = 'true'; });
  const currentButton = nav.locator('[data-outline-marker-witness]');
  // Freeze the normal border-color transition in both control images. Sampling
  // a partially faded border would let a hidden-marker negative look painted.
  await page.addStyleTag({ content: '.markdown-outline-list > button { transition: none !important; animation: none !important; }' });
  if (process.argv.includes('--outline-marker-negative-control')) await page.addStyleTag({ content: '.markdown-outline-list > button { border-left-color: transparent !important; }' });
  const markerVisible = await currentButton.evaluate(node => { const css = getComputedStyle(node); return parseFloat(css.borderLeftWidth) >= 3 && css.borderLeftColor !== 'rgba(0, 0, 0, 0)'; });
  const markerPixels = await currentButton.screenshot();
  await currentButton.evaluate(node => { node.style.borderLeftColor = 'transparent'; });
  check('hiding the current blue marker removes its visible pixels', markerVisible && !markerPixels.equals(await currentButton.screenshot()));
  await currentButton.evaluate(node => { node.style.borderLeftColor = ''; delete node.dataset.outlineMarkerWitness; });
  await page.setViewportSize({ width: 560, height: 850 }); await open();
  check('narrow overlay stays inside the editor without horizontal overflow', await page.locator('.markdown-outline').evaluate(node => { const box = node.getBoundingClientRect(); return box.width >= 220 && box.right <= innerWidth && box.left >= 0 && document.documentElement.scrollWidth <= innerWidth; }));
  await capture('outline-light-narrow'); await button('收起文档目录').click();
  check('narrow outline can be reopened from the compact rail', await button('展开文档目录').isVisible());
  await capture('outline-light-narrow-collapsed');
  await page.setViewportSize({ width: 1280, height: 850 }); await button('分栏').click();
  await page.evaluate(async () => window.editorAcceptance.settings.getState().change({ inputMode: 'standard', sync: true })); await open();
  await page.evaluate(() => { const view = window.editorAcceptance.view(); view.dispatch({ changes: { from: view.state.doc.length, insert: '\n## 自动新增章节' } }); });
  await nav.getByRole('button', { name: '自动新增章节', exact: true }).waitFor(); check('sidebar automatically adds new headings without inserting a marker', !(await source()).includes('[toc]'));
  await button('撤销编辑').click(); await page.waitForFunction(() => !document.querySelector('.markdown-outline')?.textContent.includes('自动新增章节'));
  check('following and toggling do not consume the text undo entry', await source() === fixture);
  const query = await page.evaluate(async () => {
    const { store, mcp } = window.editorAcceptance, session = store.getState().session;
    return mcp.handle({ jsonrpc: '2.0', id: 'sidebar-outline-query', method: 'tools/call', params: { name: 'markdown_toc_query_v1', arguments: { projectId: null, noteId: session.noteId, sessionId: session.sessionId, localVersion: session.localVersion, expectedRevision: session.baseRevision } } });
  });
  check('AI query agrees with the side outline without requiring [toc]', JSON.stringify(query.result.structuredContent.entries.map(entry => entry.text)) === JSON.stringify(await nav.getByRole('button').allTextContents()));
  await button('收起文档目录').click();
  await page.evaluate(original => { const view = window.editorAcceptance.view(); view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: original }, selection: { anchor: 0 } }); delete window.outlineAcceptanceView; document.documentElement.dataset.theme = 'dark'; }, original);
  await page.waitForFunction(() => !document.querySelector('.markdown-preview[aria-busy="true"]'));
}
