import { checkRichPasteSwitch } from './check-rich-paste-switch.mjs';

// Runs only in the caller's verified synthetic browser profile and memory store.
export async function checkRichPaste(page, check, screenshot) {
  const button = name => page.getByRole('button', { name, exact: true });
  const source = () => page.evaluate(() => window.editorAcceptance.store.getState().draft.content.source);
  const initial = await source();
  const html = '<h2>Word 与网页</h2><p><b>粘贴重点</b> <a href="https://example.com/source">来源</a></p>' +
    '<p style="mso-list:l0 level1 lfo1"><span style="mso-list:Ignore">1.&nbsp;</span>编号内容</p>' +
    '<table><tr><td>项目</td><td>值</td></tr><tr><td>甲 | 乙</td><td>42</td></tr></table><img src="https://paste.invalid/tracker" alt="合成图片">';
  const requests = [];
  page.on('request', request => { if (request.url().includes('paste.invalid')) requests.push(request.url()); });
  const paste = async (html, selector = '.cm-content', extra = false) => page.locator(selector).evaluate((target, { html, extra }) => {
    const clipboard = new DataTransfer();
    clipboard.setData('text/html', html); clipboard.setData('text/plain', '纯文本后备');
    if (extra) clipboard.items.add(new File(['synthetic'], 'word-image.png', { type: 'image/png' }));
    target.focus();
    target.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: clipboard }));
  }, { html, extra });
  for (const mode of ['standard', 'compatible']) {
    await page.evaluate(async mode => window.editorAcceptance.settings.getState().change({ inputMode: mode }), mode);
    await button(mode === 'standard' ? '分栏' : '即时编辑').click();
    const selector = mode === 'standard' ? '.cm-content' : 'textarea.markdown-native-input';
    await page.locator(selector).waitFor();
    await page.evaluate(() => { const view = window.editorAcceptance.view(); view.dispatch({ selection: { anchor: 0 } }); });
    await paste(html, selector, true);
    await page.waitForFunction(() => window.editorAcceptance.store.getState().draft.content.source.includes('Word 与网页'));
    const applied = await source();
    check(mode + ': HTML preserves emphasis, Word numbering, escaped table pipes and original suffix',
      applied.includes('## Word 与网页') && applied.includes('**粘贴重点**') && /1\. +编号内容/.test(applied) && applied.includes('甲 \\| 乙') && applied.endsWith(initial));
    check(mode + ': mixed HTML/image clipboard does not steal body into file-only flow', await page.evaluate(() => window.editorAcceptance.store.getState().resourceTasks.getState().phase === 'idle'));
    check(mode + ': image import limitation is visible', await page.getByRole('status').filter({ hasText: '图片未自动导入' }).count() > 0);
    await button('分栏').click();
    await page.locator('.markdown-preview-body table td').filter({ hasText: '甲 | 乙' }).waitFor();
    check(mode + ': converted cells and emphasis are visibly rendered', await page.locator('.markdown-preview-body strong').filter({ hasText: '粘贴重点' }).isVisible());
    await screenshot('rich-paste-' + mode);
    await button('撤销编辑').click(); check(mode + ': one undo restores original bytes', await source() === initial);
    await button('重做编辑').click(); check(mode + ': one redo restores complete rich paste', await source() === applied);
    await button('撤销编辑').click();
  }
  check('clipboard HTML never loads remote images', requests.length === 0);
  await page.evaluate(async () => window.editorAcceptance.settings.getState().change({ inputMode: 'standard' }));
  await button('分栏').click();
  await paste('<p>可见<a href="javascript:alert(1)">危险链接</a><script>throw new Error("paste script")</script><img src="https://paste.invalid/secret"></p>');
  check('unsafe HTML is converted without scripts, URLs or raw tags', !(await source()).includes('javascript:') && !(await source()).includes('<script') && !(await source()).includes('paste.invalid'));
  await button('撤销编辑').click();
  await paste('<b>标题干扰</b>', '.title-input'); check('title paste does not alter body', await source() === initial);
  await page.locator('.cm-content').focus();
  await page.locator('.cm-content').dispatchEvent('keydown', { key: 'V', ctrlKey: true, shiftKey: true });
  await paste('<b>不采用格式</b>'); await page.locator('.cm-content').dispatchEvent('keyup', { key: 'Shift' });
  check('Ctrl+Shift+V follows native plain text', (await source()).includes('纯文本后备') && !(await source()).includes('不采用格式'));
  await button('撤销编辑').click();
  const result = await page.evaluate(async () => {
    const { store, mcp } = window.editorAcceptance, session = store.getState().session, source = session.draft.content.source;
    const args = { projectId: null, noteId: session.noteId, sessionId: session.sessionId, localVersion: session.localVersion, expectedRevision: session.baseRevision,
      operationId: crypto.randomUUID(), plan: { source, from: 0, to: 0, html: '<p><b>MCP 富内容</b></p>', eol: session.draft.content.textFormat.eol } };
    const invoke = (id, args) => mcp.handle({ jsonrpc: '2.0', id, method: 'tools/call', params: { name: 'markdown_rich_paste_v1', arguments: args } });
    const first = await invoke('paste-first', args), again = await invoke('paste-again', args);
    const stale = await invoke('paste-stale', { ...args, operationId: crypto.randomUUID() });
    const status = await mcp.handle({ jsonrpc: '2.0', id: 'paste-status', method: 'tools/call', params: { name: 'operations_get', arguments: { projectId: null, operationId: args.operationId } } });
    return { first: first.result.structuredContent, again: again.result.structuredContent, stale: stale.result.structuredContent, status: status.result.structuredContent };
  });
  check('MCP shares typed transaction and original verifiable receipt', result.first.result.state === 'draft_applied' && result.status.state === 'draft_applied');
  check('MCP same operation is idempotent', JSON.stringify(result.first) === JSON.stringify(result.again));
  check('MCP stale snapshot is rejected', result.stale.result.state === 'conflict');
  await button('撤销编辑').click(); check('MCP paste shares UI undo', await source() === initial);
  await page.evaluate(() => document.documentElement.dataset.theme = 'light');
  await page.setViewportSize({ width: 560, height: 850 });
  await paste('<p><b>小屏粘贴</b></p>');
  check('paste notice stays within narrow viewport', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await screenshot('rich-paste-light-560');
  await button('撤销编辑').click();
  await page.setViewportSize({ width: 1280, height: 850 });
  await page.evaluate(() => document.documentElement.dataset.theme = 'dark');
  await checkRichPasteSwitch(page, check, screenshot);
}
