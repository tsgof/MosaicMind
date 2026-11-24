import { openPageEditorOptions } from './page-appearance-controls.mjs';
import { nativeTargetPixels } from './quick-navigation-pixel-checks.mjs';
import { checkNavigationFeedback } from './quick-navigation-feedback-cases.mjs';
export async function checkQuickNavigation(page, check, shot) {
  const button = name => page.getByRole('button', { name, exact: true });
  const rail = page.getByRole('navigation', { name: '文档左侧快速导航' });
  let denseThickness = 0;
  let denseSpacing = 0;
  const setSource = async source => {
    await page.evaluate(source => { const view = window.editorAcceptance.view(); view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: source }, selection: { anchor: 0 } }); }, source);
    await page.waitForFunction(async () => (await window.editorAcceptance.navigation({ action: 'query' })).state === 'ok');
    await rail.locator('[data-quick-id]:enabled').first().waitFor();
  };
  const fixture = '# 开始\r\n\r\n' + Array.from({ length: 130 }, (_, i) => `${i === 30 ? '## 中间章节\r\n\r\n' : ''}段落 ${i}：原文 🧩 **意义** [链接](https://example.com)。${'可读正文用于验证真实滚动。'.repeat(4)}`).join('\r\n\r\n') + '\r\n';
  await page.evaluate(() => document.documentElement.dataset.theme = 'dark');
  for (const inputMode of ['standard', 'compatible']) {
    await page.evaluate(inputMode => window.editorAcceptance.settings.getState().change({ inputMode, sync: false }), inputMode);
    await button('源码').click(); await setSource(fixture);
    if (inputMode === 'standard') {
      await checkNavigationFeedback(page, check, shot);
      denseThickness = await rail.locator('[data-quick-id]:not([aria-current]) i').first().evaluate(node => node.getBoundingClientRect().height);
      denseSpacing = await rail.locator('[data-quick-id]').first().evaluate(node => node.getBoundingClientRect().height);
    }
    check(`${inputMode}: fixture retains raw CRLF authority`, await page.evaluate(() => window.editorAcceptance.store.getState().draft.content.source.includes('\r\n')));
    for (const mode of ['源码', '分栏', '即时编辑', '阅读预览']) {
      await button(mode).click();
      await page.waitForTimeout(350);
      const target = rail.locator('[data-kind="paragraph"]').nth(15);
      const expectedPrefix = (await target.locator('span').textContent()).match(/^段落 \d+：/)[0];
      check(`${inputMode}/${mode}: continuous navigation includes every paragraph without paging`, await rail.locator('[data-quick-id]').count() === 132 && await rail.locator('.quick-navigation-pages').count() === 0);
      await target.scrollIntoViewIfNeeded();
      const before = await page.evaluate(() => { const c = window.editorAcceptance; return { head: c.view().state.selection.main.head, source: c.store.getState().draft.content.source, top: document.querySelector('.markdown-preview-pane').scrollTop }; });
      await target.hover(); const card = page.getByRole('dialog', { name: '段落摘要' }); await card.waitFor();
      check(`${inputMode}/${mode}: pure text summary`, (await card.textContent()).includes('原文 🧩 意义 链接') && !(await card.textContent()).includes('**'));
      await card.hover(); await page.waitForTimeout(260);
      check(`${inputMode}/${mode}: pointer crosses into card without dismissal`, await card.isVisible());
      check(`${inputMode}/${mode}: hover does not move selection`, await page.evaluate(head => window.editorAcceptance.view().state.selection.main.head === head, before.head));
      check(`${inputMode}/${mode}: hover does not scroll preview`, await page.evaluate(top => document.querySelector('.markdown-preview-pane').scrollTop === top, before.top));
      await card.getByRole('button', { name: '定位此处' }).click();
      await page.waitForTimeout(180);
      if (mode === '阅读预览') {
        const geometry = await page.evaluate(id => { const pane = document.querySelector('.markdown-preview-pane'), element = pane.querySelector(`[data-source-start="${id}"]`); return { top: pane.scrollTop, dy: element.getBoundingClientRect().top - pane.getBoundingClientRect().top }; }, await target.getAttribute('data-quick-id'));
        check(`${inputMode}/${mode}: real preview target visible`, geometry.top > 100 && Math.abs(geometry.dy - 12) < 3);
      } else {
        const reached = await page.evaluate(() => { const view = window.editorAcceptance.view(), input = document.querySelector('.markdown-native-input'); return { text: view.state.doc.lineAt(view.state.selection.main.head).text, top: input && !view.dom.classList.contains('cm-native-live') ? input.scrollTop : view.scrollDOM.scrollTop }; });
        check(`${inputMode}/${mode}: actual selection and scroll reach target`, reached.text.startsWith(expectedPrefix) && reached.top > 100);
        if (inputMode === 'compatible') { await page.mouse.move(1300, 30); await page.waitForTimeout(220); const pixels = await nativeTargetPixels(page); check(`${mode}: actual native target line changes pixels while adjacent line stays unchanged`, pixels.target > 5 && pixels.adjacent === 0); }
      }
      check(`${inputMode}/${mode}: navigation preserves original CRLF source`, await page.evaluate(source => window.editorAcceptance.store.getState().draft.content.source === source, before.source));
      await shot(`${inputMode}-${mode}`);
      await page.mouse.move(1300, 30); await page.keyboard.press('Escape');
    }
  }
  await button('分栏').click();
  await page.evaluate(() => window.editorAcceptance.settings.getState().change({ sync: true }));
  const preview = page.locator('.markdown-preview-pane');
  await preview.click({ position: { x: 10, y: 10 } }); await preview.evaluate(pane => { pane.scrollTop = 0; }); await page.waitForTimeout(200);
  await preview.hover({ position: { x: 40, y: 200 } }); const activeBefore = await rail.locator('[aria-current="location"]').getAttribute('data-quick-id');
  // Let Chromium settle compositor hit testing before starting an independent wheel gesture.
  await page.waitForTimeout(600);
  await preview.evaluate(pane => { window.quickNavigationWheel = false; pane.addEventListener('wheel', () => { window.quickNavigationWheel = true; }, { once: true, capture: true }); });
  await page.mouse.wheel(0, 900);
  await page.waitForFunction(() => window.quickNavigationWheel && document.querySelector('.markdown-preview-pane').scrollTop > 100);
  check('split preview really scrolled', await preview.evaluate(pane => pane.scrollTop > 100));
  await page.waitForFunction(before => document.querySelector('.quick-navigation [aria-current="location"]')?.dataset.quickId !== before, activeBefore);
  check('split current marker follows actual preview wheel', true);
  const headBeforePreviewJump = await page.evaluate(() => window.editorAcceptance.view().state.selection.main.head);
  const previewTarget = rail.locator('[data-kind="paragraph"]').nth(3), previewId = await previewTarget.getAttribute('data-quick-id');
  await previewTarget.click(); await page.waitForTimeout(180);
  check('split follows operated preview without moving source selection', await page.evaluate(({ head, id }) => {
    const pane = document.querySelector('.markdown-preview-pane'), target = pane.querySelector(`[data-source-start="${id}"]`);
    return window.editorAcceptance.view().state.selection.main.head === head && Math.abs(target.getBoundingClientRect().top - pane.getBoundingClientRect().top - 12) < 3;
  }, { head: headBeforePreviewJump, id: previewId }));
  await page.evaluate(() => window.editorAcceptance.settings.getState().change({ sync: false }));
  for (const inputMode of ['standard', 'compatible']) {
    await page.evaluate(inputMode => window.editorAcceptance.settings.getState().change({ inputMode }), inputMode);
    await button('源码').click();
    // End the preceding pane's wheel gesture before exercising another scroller/channel.
    await page.waitForTimeout(600);
    const body = page.getByRole('textbox', { name: '笔记正文' }); await body.click(); await body.press('Control+Home'); await page.waitForTimeout(150);
    const before = await rail.locator('[aria-current="location"]').getAttribute('data-quick-id');
    const scrollTarget = inputMode === 'standard' || await page.locator('.cm-native-live').count() ? page.locator('.cm-scroller') : body;
    await scrollTarget.hover({ position: { x: 20, y: 160 } }); await page.waitForTimeout(600); await page.mouse.wheel(0, 1100);
    await page.waitForFunction(() => { const view = window.editorAcceptance.view(); const input = view.dom.querySelector('.markdown-native-input'); return (input && !view.dom.classList.contains('cm-native-live') ? input : view.scrollDOM).scrollTop > 100; });
    await page.waitForFunction(before => document.querySelector('.quick-navigation [aria-current="location"]')?.dataset.quickId !== before, before);
    check(`${inputMode}: marker follows actual source wheel`, true);
  }
  await button('源码').click();
  await setSource('单段文档。');
  check('single paragraph spacing reaches the 22px upper bound', await rail.locator('[data-quick-id]').first().evaluate(node => node.getBoundingClientRect().height === 22));
  await setSource('前言。\n\n不含标题的 **正文**。\n\n重复。\n\n重复。\n\n末尾书签 🧩。');
  check('paragraph navigation without headings', await rail.locator('[data-kind="heading"]').count() === 0 && await rail.locator('[data-quick-id]').count() === 5);
  await button('展开文档目录').click(); await page.getByRole('navigation', { name: '当前文档目录' }).getByText('正文没有标题。').waitFor();
  check('merged directory truthfully handles a document without headings', true);
  await button('收起文档目录').click();
  const sparseThickness = await rail.locator('[data-quick-id]:not([aria-current]) i').first().evaluate(node => node.getBoundingClientRect().height);
  check('line thickness decreases with document item count and stays in aesthetic bounds', denseThickness >= 1.25 && denseThickness < sparseThickness && sparseThickness <= 2.75);
  const sparseSpacing = await rail.locator('[data-quick-id]').first().evaluate(node => node.getBoundingClientRect().height);
  check('spacing grows for sparse documents within 10–22px bounds', denseSpacing >= 10 && sparseSpacing > denseSpacing && sparseSpacing < 22);
  await shot('adaptive-spacing-sparse');
  const composingBody = page.getByRole('textbox', { name: '笔记正文' });
  await composingBody.dispatchEvent('compositionstart', { data: '测' });
  const duringIme = await page.evaluate(async () => { const c = window.editorAcceptance, q = await c.navigation({ action: 'query' });
    return c.navigation({ action: 'locate', snapshot: q.snapshot, entryId: q.entries.at(-1).id }); });
  check('composition guard refuses navigation', duringIme.state === 'failed' && duringIme.error.code === 'invalid_target');
  await composingBody.dispatchEvent('compositionend', { data: '' });
  const target = rail.locator('[data-quick-id]').last(); await target.hover();
  const card = page.getByRole('dialog', { name: '段落摘要' }); await card.waitFor();
  const head = await page.evaluate(() => window.editorAcceptance.view().state.selection.main.head);
  await card.getByRole('button', { name: '添加书签' }).click();
  await card.getByRole('button', { name: '取消书签' }).waitFor();
  check('bookmark creation preserves caret and source', await page.evaluate(head => window.editorAcceptance.view().state.selection.main.head === head, head));
  check('bookmark icon synchronizes immediately', await target.getByLabel('已加书签').count() === 1);
  await page.mouse.move(1300, 30); await page.keyboard.press('Escape');
  await page.evaluate(() => { const view = window.editorAcceptance.view(); view.dispatch({ changes: { from: 0, insert: '新增前言 🧩\n\n' } }); });
  await page.waitForFunction(async () => (await window.editorAcceptance.navigation({ action: 'query' })).bookmarks[0]?.status === 'valid');
  await button('查看书签').click(); await rail.getByRole('button', { name: /^定位书签/ }).click();
  check('bookmark page has its own header and no directory or rail tools', await rail.locator('.quick-navigation-tools').count() === 0 && await rail.getByRole('navigation', { name: '当前文档书签' }).isVisible() && await button('收起书签').isVisible());
  await shot('bookmark-page');
  check('bookmark relocates after insertion', await page.evaluate(() => { const view = window.editorAcceptance.view(); return view.state.doc.lineAt(view.state.selection.main.head).text === '末尾书签 🧩。'; }));
  await page.evaluate(() => { const view = window.editorAcceptance.view(), line = view.state.doc.lineAt(view.state.selection.main.head); view.dispatch({ changes: { from: line.from, to: line.to, insert: '' } }); });
  await rail.getByText(/位置已失效/).waitFor();
  check('deleted bookmark target is invalid rather than guessed', await rail.getByRole('button', { name: /^定位书签/ }).isDisabled());
  await shot('invalid-bookmark');
  await rail.getByRole('button', { name: /^删除书签/ }).click(); await rail.getByText('暂无书签').waitFor();
  await button('收起书签').click();
  await setSource('左侧。\n\n重复。\n\n右侧。\n\n重复。\n\n尾部。');
  await rail.locator('[data-quick-id]').nth(1).hover(); await card.waitFor();
  await card.getByRole('button', { name: '添加书签' }).click(); await card.getByRole('button', { name: '取消书签' }).waitFor();
  await page.mouse.move(1300, 30); await page.keyboard.press('Escape');
  await page.evaluate(() => { const view = window.editorAcceptance.view(); view.dispatch({ changes: { from: view.state.doc.line(3).from, to: view.state.doc.line(5).from, insert: '' } }); });
  await button('查看书签').click(); await rail.getByText(/位置已失效/).waitFor();
  check('deleting original duplicate never adopts the remaining identical paragraph', await rail.getByRole('button', { name: /^定位书签/ }).isDisabled());
  await rail.getByRole('button', { name: /^删除书签/ }).click(); await rail.getByText('暂无书签').waitFor();
  await button('收起书签').click();
  const original = await page.evaluate(() => window.editorAcceptance.store.getState().draft.content.source);
  const editorBody = page.getByRole('textbox', { name: '笔记正文' }); await editorBody.focus(); await editorBody.press('Control+End'); await editorBody.press('End'); await editorBody.press('!');
  await page.evaluate(() => { window.editorAcceptance.view().dom.dataset.navigationInstance = 'retained'; });
  await button('即时编辑').click(); await button('分栏').click(); await button('源码').click();
  await button('撤销编辑').click();
  check('mode switches retain editor instance and undo the actual input', await page.evaluate(source => window.editorAcceptance.view().dom.dataset.navigationInstance === 'retained' && window.editorAcceptance.store.getState().draft.content.source === source, original));
  await rail.locator('[data-quick-id]:enabled').first().waitFor();
  await page.setViewportSize({ width: 620, height: 780 });
  await button('展开快速导航').click();
  if (!await rail.locator('[data-quick-id]').first().isVisible()) await button('展开快速导航').click();
  await rail.locator('[data-quick-id]').first().focus(); await card.waitFor();
  const box = await card.boundingBox();
  check('narrow keyboard summary stays within viewport', box.x >= 0 && box.y >= 0 && box.x + box.width <= 620 && box.y + box.height <= 780);
  const keyboardHead = await page.evaluate(() => window.editorAcceptance.view().state.selection.main.head);
  await page.keyboard.press('ArrowRight');
  check('keyboard enters actionable summary without moving caret', await card.getByRole('button', { name: '定位此处' }).evaluate(e => e === document.activeElement) && await page.evaluate(head => window.editorAcceptance.view().state.selection.main.head === head, keyboardHead));
  await shot('narrow-keyboard'); await page.keyboard.press('Escape');
  check('Escape closes keyboard summary', !await card.isVisible());
  await page.setViewportSize({ width: 1360, height: 920 });
  await page.evaluate(() => document.documentElement.dataset.theme = 'light');
  await shot('light');
  await openPageEditorOptions(page); await page.getByRole('checkbox', { name: '左侧快速导航' }).uncheck();
  check('appearance setting hides quick navigation', !await rail.isVisible());
  await button('展开文档目录').press('Enter');
  check('directory remains accessible when compact navigation is disabled', await rail.getByRole('navigation', { name: '当前文档目录' }).isVisible());
  await button('收起文档目录').click();
  check('closing directory respects the disabled compact-navigation setting', !await rail.isVisible() && await button('页面与阅读').evaluate(node => node === document.activeElement));
  await openPageEditorOptions(page); await page.getByRole('checkbox', { name: '左侧快速导航' }).check(); await button('页面与阅读').click();
  if (await button('展开文档目录').count()) await button('展开文档目录').click();
  check('outline is merged into the left navigation with no right directory', await button('收起文档目录').count() === 1 && await rail.locator('.markdown-outline').count() === 1 && await page.locator('.markdown-editor-layout > .markdown-outline').count() === 0);
  await button('收起文档目录').click();
}
