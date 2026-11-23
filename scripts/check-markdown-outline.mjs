import { selectMarkdownDisplay } from './select-markdown-display.mjs';
// The directory is an expanded view of the left quick-navigation rail.
export async function checkMarkdownOutline(page, check, screenshot) {
  const button = name => page.getByRole('button', { name, exact: true });
  const rail = page.getByRole('navigation', { name: '文档左侧快速导航' });
  const nav = page.getByRole('navigation', { name: '当前文档目录' });
  const capture = async name => { await page.waitForTimeout(180); await screenshot(name); };
  const source = () => page.evaluate(() => window.editorAcceptance.store.getState().draft.content.source);
  const original = await source();
  const fixture = '# 开发约定\n\n' + '正文段落，用于验证真实滚动。\n\n'.repeat(24) + '## AI 可操作性与 MCP\n\n' + '中间正文段落。\n\n'.repeat(24) + '## 插件化与可扩展性\n\n' + '结尾正文。\n\n'.repeat(24);
  await page.evaluate(fixture => {
    const view = window.editorAcceptance.view();
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: fixture }, selection: { anchor: 0 } });
    window.outlineAcceptanceView = view;
  }, fixture);
  const open = async () => {
    if (!await nav.isVisible()) {
      if (!await button('展开文档目录').isVisible()) await button('展开快速导航').click();
      await button('展开文档目录').click();
    }
    await nav.waitFor();
    await page.waitForFunction(() => document.querySelector('.markdown-outline nav')?.getAttribute('aria-busy') === 'false');
  };
  const current = name => nav.getByRole('button', { name, exact: true }).getAttribute('aria-current');
  await open();
  check('directory needs no source marker or text changes', await source() === fixture && !fixture.includes('[toc]'));
  check('all real headings retain hierarchy', JSON.stringify(await nav.getByRole('button').allTextContents()) === JSON.stringify(['开发约定', 'AI 可操作性与 MCP', '插件化与可扩展性']) && await nav.getByRole('button').nth(1).evaluate(node => node.style.getPropertyValue('--outline-depth') === '1'));
  check('directory lives inside the left rail and there is no right directory', await rail.locator('.markdown-outline').count() === 1 && await page.locator('.markdown-editor-layout > .markdown-outline').count() === 0 && await rail.evaluate(node => {
    const box = node.getBoundingClientRect(), panes = document.querySelector('.markdown-panes').getBoundingClientRect();
    return box.right <= panes.left && box.width >= 220 && box.height > 400;
  }));
  await capture('outline-left-dark');
  for (const inputMode of ['standard', 'compatible']) {
    await page.evaluate(inputMode => window.editorAcceptance.settings.getState().change({ inputMode, sync: false }), inputMode);
    for (const mode of ['源码', '即时编辑', '分栏', '阅读预览']) {
      await button(mode).click(); await open();
      const before = await page.evaluate(() => window.editorAcceptance.view().state.selection.main.head);
      await nav.getByRole('button', { name: '插件化与可扩展性', exact: true }).click();
      if (mode === '阅读预览') {
        await page.waitForFunction(() => document.querySelector('.markdown-preview-pane').scrollTop > 100);
        check(inputMode + '/reading: directory scrolls preview and preserves source caret', await page.evaluate(head => window.editorAcceptance.view().state.selection.main.head === head, before));
      } else {
        await page.waitForFunction(() => window.editorAcceptance.view().state.doc.lineAt(window.editorAcceptance.view().state.selection.main.head).text === '## 插件化与可扩展性');
        check(inputMode + '/' + mode + ': directory reaches the actual source heading', true);
      }
      await page.waitForFunction(() => document.querySelector('.markdown-outline [aria-current="location"]')?.textContent === '插件化与可扩展性');
      check(inputMode + '/' + mode + ': active heading follows and editor/source survive', await current('插件化与可扩展性') === 'location' && await source() === fixture && await page.evaluate(() => window.editorAcceptance.view() === window.outlineAcceptanceView));
    }
    await selectMarkdownDisplay(page, '源码'); await open();
    await page.evaluate(() => window.editorAcceptance.view().dispatch({ selection: { anchor: 0 } }));
    await page.waitForFunction(() => document.querySelector('.markdown-outline [aria-current="location"]')?.textContent === '开发约定');
    check(inputMode + ': caret updates the heading section', await current('开发约定') === 'location');
    await page.evaluate(() => {
      const view = window.editorAcceptance.view();
      // With source folding the textarea projects only an active block; the CM scroller owns the document.
      const fullInput = !view.dom.classList.contains('cm-native-live') && view.dom.querySelector('.markdown-native-input');
      const node = fullInput || view.scrollDOM;
      node.dispatchEvent(new WheelEvent('wheel', { bubbles: true, deltaY: 500 })); node.scrollTop = node.scrollHeight;
    });
    await page.waitForFunction(() => document.querySelector('.markdown-outline [aria-current="location"]')?.textContent === '插件化与可扩展性');
    check(inputMode + ': actual source scrolling follows heading section', await current('插件化与可扩展性') === 'location');
  }
  await selectMarkdownDisplay(page, '阅读预览'); await open();
  await page.locator('.markdown-preview-pane').evaluate(node => node.scrollTop = 0);
  await page.waitForFunction(() => document.querySelector('.markdown-outline [aria-current="location"]')?.textContent === '开发约定');
  check('preview scrolling follows current heading', await current('开发约定') === 'location');
  const before = await page.evaluate(() => ({ head: window.editorAcceptance.view().state.selection.main.head, source: window.editorAcceptance.store.getState().draft.content.source }));
  await button('收起文档目录').click();
  check('collapse returns to short marks with a real reopen control', await button('展开文档目录').isVisible() && await rail.locator('[data-quick-id]').count() > 0);
  await open();
  check('collapse preserves source, caret and editor', await page.evaluate(before => window.editorAcceptance.view().state.selection.main.head === before.head && window.editorAcceptance.store.getState().draft.content.source === before.source && window.editorAcceptance.view() === window.outlineAcceptanceView, before));
  await nav.getByRole('button', { name: 'AI 可操作性与 MCP', exact: true }).focus(); await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelector('.markdown-preview-pane').scrollTop > 100);
  await page.waitForFunction(() => document.querySelector('.markdown-outline [aria-current="location"]')?.textContent === 'AI 可操作性与 MCP');
  check('keyboard navigation actually reaches preview target', await current('AI 可操作性与 MCP') === 'location');
  await page.evaluate(() => document.documentElement.dataset.theme = 'light');
  const marker = nav.locator('[aria-current="location"]');
  await page.addStyleTag({ content: '.markdown-outline-list > button { transition: none !important; }' });
  if (process.argv.includes('--outline-marker-negative-control')) await page.addStyleTag({ content: '.markdown-outline-list > button { border-left-color: transparent !important; }' });
  const visible = await marker.evaluate(node => { const css = getComputedStyle(node); return parseFloat(css.borderLeftWidth) >= 3 && css.borderLeftColor !== 'rgba(0, 0, 0, 0)'; });
  const pixels = await marker.screenshot(); await marker.evaluate(node => node.style.borderLeftColor = 'transparent');
  check('active heading marker changes real pixels', visible && !pixels.equals(await marker.screenshot()));
  await marker.evaluate(node => node.style.borderLeftColor = ''); await capture('outline-left-light');
  await page.setViewportSize({ width: 560, height: 850 }); await open();
  check('narrow left directory stays inside viewport', await rail.evaluate(node => { const box = node.getBoundingClientRect(); return box.width >= 220 && box.left >= 0 && box.right <= innerWidth && document.documentElement.scrollWidth <= innerWidth; }));
  await capture('outline-left-narrow'); await page.keyboard.press('Escape');
  // Escape is handled by the focused directory control; toolbar offers another way to reopen.
  await page.setViewportSize({ width: 1280, height: 850 }); await selectMarkdownDisplay(page, '分栏');
  await page.evaluate(() => window.editorAcceptance.settings.getState().change({ inputMode: 'standard', sync: true })); await open();
  await page.evaluate(() => { const view = window.editorAcceptance.view(); view.dispatch({ changes: { from: view.state.doc.length, insert: '\n## 自动新增章节' } }); });
  await nav.getByRole('button', { name: '自动新增章节', exact: true }).waitFor();
  check('edits update directory without adding source markers', !(await source()).includes('[toc]'));
  await button('撤销编辑').click(); await page.waitForFunction(() => !document.querySelector('.markdown-outline')?.textContent.includes('自动新增章节'));
  check('navigation and folding preserve text undo', await source() === fixture);
  const query = await page.evaluate(async () => {
    const { store, mcp } = window.editorAcceptance, session = store.getState().session;
    return mcp.handle({ jsonrpc: '2.0', id: 'left-outline-query', method: 'tools/call', params: { name: 'markdown_toc_query_v1', arguments: { projectId: null, noteId: session.noteId, sessionId: session.sessionId, localVersion: session.localVersion, expectedRevision: session.baseRevision } } });
  });
  check('AI heading query agrees with merged directory', JSON.stringify(query.result.structuredContent.entries.map(entry => entry.text)) === JSON.stringify(await nav.getByRole('button').allTextContents()));
  await button('收起文档目录').click();
  await page.evaluate(original => { const view = window.editorAcceptance.view(); view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: original }, selection: { anchor: 0 } }); delete window.outlineAcceptanceView; document.documentElement.dataset.theme = 'dark'; }, original);
}
