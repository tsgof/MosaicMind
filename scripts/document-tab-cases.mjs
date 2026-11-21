export async function checkDocumentTabs(page, check, shot) {
  const strip = page.getByRole('tablist', { name: '已打开文档' });
  const a = strip.getByRole('tab', { name: /^Cherry Markdown/ });
  const b = strip.getByRole('tab', { name: /^另一篇合成文档/ });
  const editor = page.getByRole('textbox', { name: '笔记正文', exact: true });
  const switchMode = name => page.getByRole('group', { name: 'Markdown 显示方式' }).getByRole('button', { name, exact: true }).click();
  await a.waitFor();
  await switchMode('即时编辑');
  await page.evaluate(() => {
    const { store, view } = window.editorAcceptance;
    window.firstDocumentSession = store.getState().session;
    window.firstSource = view().state.doc.toString();
    view().dispatch({ changes: { from: 0, insert: '保留多文档撤销\n\n' }, selection: { anchor: 10, head: 2 }, userEvent: 'input.type' });
  });
  check('an unsaved draft shows a distinct SVG plus accessible status', await a.getAttribute('aria-label').then(label => label.includes('未保存')) && await a.locator('svg.lucide-pen-line').isVisible());
  const cm = page.locator('.cm-editor .cm-scroller');
  await cm.hover(); await page.mouse.wheel(0, 430);
  await page.waitForFunction(() => window.editorAcceptance.view().scrollDOM.scrollTop >= 410);
  const offset = await cm.evaluate(node => node.scrollTop);
  await page.getByRole('button', { name: '另一篇合成文档', exact: true }).click();
  await b.waitFor();
  await switchMode('阅读预览');
  check('the inactive and active tabs expose their own modes and SVG shapes', await a.locator('svg.lucide-file-pen-line').count() === 1 && await b.locator('svg.lucide-book-open').count() === 1);
  await page.locator('.markdown-preview[aria-busy="false"]').waitFor();
  await shot('document-tabs-light');
  await b.press('ArrowLeft');
  check('arrow navigation focuses without activating', await a.evaluate(node => document.activeElement === node) && await b.getAttribute('aria-selected') === 'true');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.editorAcceptance.view().scrollDOM.scrollTop >= 410);
  const restored = await page.evaluate(() => {
    const { store, view } = window.editorAcceptance;
    const { anchor, head } = view().state.selection.main;
    return { same: store.getState().session === window.firstDocumentSession, mode: store.getState().editorMode,
      anchor, head, scroll: view().scrollDOM.scrollTop };
  });
  check(`tab round trip restores session, mode, backwards selection and viewport (${JSON.stringify({ restored, offset })})`,
    restored.same && restored.mode === 'live' && restored.anchor === 10 && restored.head === 2 && Math.abs(restored.scroll - offset) <= 3);
  await editor.press('Control+z');
  check('undo still edits the same original text', await page.evaluate(() => window.editorAcceptance.view().state.doc.toString() === window.firstSource));
  await editor.dispatchEvent('compositionstart', { data: '测' });
  await b.click();
  check('candidate composition blocks activation', await a.getAttribute('aria-selected') === 'true');
  await editor.dispatchEvent('compositionend', { data: '' });
  await page.waitForFunction(() => !window.editorAcceptance.store.getState().session.composing);
  await page.evaluate(() => { window.failNoteSave = true; });
  await b.click();
  await strip.getByRole('tab', { name: /保存待核实/ }).waitFor();
  check('failed intent blocks activation and stays visible via a different SVG', await a.locator('svg.lucide-file-search').count() === 1 && await a.getAttribute('aria-selected') === 'true');
  await a.press('Delete');
  check('a failed save cannot close the tab', await a.isVisible() && await b.isVisible());
  await page.evaluate(() => { window.failNoteSave = false; });
  await b.click();
  await page.waitForFunction(() => window.editorAcceptance.store.getState().editorMode === 'preview');
  await b.press('Control+Tab');
  await a.evaluate(node => node.getAttribute('aria-selected'));
  await page.waitForFunction(() => window.editorAcceptance.store.getState().session === window.firstDocumentSession);
  check('Ctrl+Tab returns to the most recent tab', await a.getAttribute('aria-selected') === 'true');
  await page.evaluate(async () => {
    const { store, repo } = window.editorAcceptance;
    const model = store.getState().active;
    for (let i = 0; i < 11; ++i) {
      const id = crypto.randomUUID();
      repo.records.set(id, { ...model, id, revision: 1, title: `合成文档 ${i + 1} · 用于检查很长的文件名与窄窗布局` });
      await store.getState().openNote(id);
    }
  });
  await page.setViewportSize({ width: 560, height: 780 });
  await page.emulateMedia({ reducedMotion: 'reduce', forcedColors: 'active' });
  const overflow = page.getByRole('button', { name: /全部已打开文档，13 篇/ });
  await overflow.press('Enter');
  const list = page.getByRole('group', { name: '全部已打开文档及状态' });
  check('narrow window exposes all labels without wrapping or pushing the viewport', await strip.getByRole('tab', { selected: true }).isVisible() &&
    await list.locator('.document-tab-menu-select').count() === 13 && await page.evaluate(() => document.documentElement.scrollWidth === innerWidth));
  await shot('document-tabs-narrow-high-contrast');
  await page.keyboard.press('Escape');
  check('overflow escape restores focus', await overflow.evaluate(node => node === document.activeElement));
  await page.emulateMedia({ reducedMotion: null, forcedColors: null });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole('button', { name: '切换深色主题', exact: true }).click();
  await page.setViewportSize({ width: 560, height: 780 });
  await shot('document-tabs-narrow-dark');
  await page.setViewportSize({ width: 1440, height: 900 });
  const [oldId, otherId] = await page.evaluate(async () => {
    const { store, repo } = window.editorAcceptance;
    const otherId = store.getState().active.id, model = store.getState().active, id = crypto.randomUUID();
    repo.records.set(id, { ...model, id, revision: 1, title: '旧富文本样本', content: { format:'tiptap', schemaVersion:1,
      document:{ type:'doc', content:[{ type:'paragraph', content:[{ type:'text', text:'旧正文' }] }] } } });
    await store.getState().openNote(id);
    return [id, otherId];
  });
  const prose = page.locator('.editor-host-frame:not([hidden]) .prose-editor');
  await prose.press('End');
  await page.keyboard.insertText('保留富文本撤销');
  const oldEditor = await prose.elementHandle();
  await page.evaluate(id => window.editorAcceptance.store.getState().openNote(id), otherId);
  await page.evaluate(id => window.editorAcceptance.store.getState().openNote(id), oldId);
  check('legacy rich text keeps its original editor and remains in its original format', await prose.evaluate((node, old) => node === old && node.textContent === '旧正文保留富文本撤销', oldEditor));
  await prose.press('Control+z');
  check('legacy rich text can undo after the round trip', await prose.textContent() === '旧正文');
}
