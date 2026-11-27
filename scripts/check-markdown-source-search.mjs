import { searchFixture as fixture } from './cherry-workbench-source.mjs';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';
import { checkRepeatSearch } from './check-markdown-repeat-search.mjs';

export async function checkSourceSearch(page, check, shot) {
  const search = page.getByRole('search', { name: '当前文档查找替换' });
  const query = search.getByRole('textbox', { name: '查找文本' });
  const replacement = search.getByRole('textbox', { name: '替换为' });
  const button = (name) => search.getByRole('button', { name, exact: true });
  const buttonOpen = page.getByRole('button', { name: '查找替换', exact: true });
  const edit = () => page.getByRole('textbox', { name: '笔记正文' });
  const source = () => page.evaluate(() => window.editorAcceptance.store.getState().draft.content.source);
  const setDoc = (insert) =>
    page.evaluate((insert) => {
      const view = window.editorAcceptance.view();
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert }, selection: { anchor: 0 } });
    }, insert);
  const mode = (inputMode) =>
    page.evaluate((inputMode) => window.editorAcceptance.settings.getState().change({ inputMode }), inputMode);
  const palette = (theme) =>
    page.evaluate((theme) => {
      document.documentElement.dataset.theme = theme;
    }, theme);
  const count = (total) =>
    page.waitForFunction(
      (total) =>
        document.querySelector('.markdown-find .cherry-searcher__counter')?.textContent.split('/')[1] === String(total),
      total,
      { timeout: 6000 },
    );
  const waitMessage = (text) => search.getByText(text, { exact: false }).first().waitFor();
  const counters = () => search.locator('.cherry-searcher__counter').textContent();
  const close = async () => {
    await query.press('Escape');
    await search.waitFor({ state: 'detached' });
  };
  const selection = () =>
    page.evaluate(() => window.editorAcceptance.view().state.selection.ranges.map((range) => [range.from, range.to]));
  const oldRanges = () => [...fixture.matchAll(/cat/g)].map((match) => [match.index, match.index + 3]);
  const undo = () => page.getByRole('button', { name: '撤销编辑', exact: true }).click();
  for (const [input, display, theme, width] of [
    ['standard', '分栏', 'light', 1200], ['standard', '源码', 'dark', 640],
    ['compatible', '分栏', 'light', 1200], ['compatible', '源码', 'dark', 640],
  ]) {
    await mode(input);
    await page.setViewportSize({ width, height: 760 });
    await palette(theme);
    await checkRepeatSearch(page, { input, display, check, shot, composition: true });
    await checkRepeatSearch(page, { input, display, check, shot, composition: true, f3: true });
  }
  await mode('standard');
  await page.setViewportSize({ width: 1200, height: 760 });
  await palette('light');
  await selectMarkdownDisplay(page, '分栏');
  await edit().press('Control+f');
  await query.waitFor();
  check(
    'W02 Ctrl+F opens a collapsed Cherry search row',
    !(await replacement.isVisible()) && (await button('展开替换').getAttribute('aria-expanded')) === 'false',
  );
  const layout = await search.evaluate((node) => {
    const panel = node.getBoundingClientRect(),
      editor = node.closest('.cm-editor').getBoundingClientRect();
    return { top: panel.top - editor.top, right: editor.right - panel.right, width: panel.width };
  });
  check(
    `W02 panel is an overlay anchored at the original upper-right of the source editor: ${JSON.stringify(layout)}`,
    Math.abs(layout.top - 16) < 1 && Math.abs(layout.right - 16) < 1 && layout.width === 438,
  );
  await shot('w02-split-light-collapsed');
  await query.fill('cat');
  await count(10);
  await button('全字匹配').click();
  await count(5);
  check(
    'W02 ab keeps whole English words and ignores substrings',
    (await button('全字匹配').getAttribute('aria-pressed')) === 'true',
  );
  await button('区分大小写').click();
  await count(4);
  await query.fill('中文');
  await count(1);
  await button('下一个').click();
  const chinese = fixture.indexOf('中文');
  check(
    'W02 Unicode whole-word matches only the isolated Chinese term',
    JSON.stringify(await selection()) === JSON.stringify([[chinese, chinese + 2]]),
  );
  await button('全字匹配').click();
  await count(5);
  await query.fill('aa');
  await count(2);
  check('W02 skips overlaps by default', (await counters()).endsWith('/2'));
  await query.press('Control+h');
  await replacement.waitFor();
  check(
    'W02 Ctrl+H expands the second row and focuses replacement',
    await replacement.evaluate((node) => document.activeElement === node),
  );
  await query.fill('no match');
  await count(0);
  check(
    'W02 no matches actually disable select-all and replace',
    (await button('选中全部匹配').isDisabled()) && (await button('全部替换（0 项）').isDisabled()),
  );
  await query.fill('cat');
  await count(9);
  await shot('w02-split-light-expanded');
  const buttonSelect = button('选中全部匹配');
  const version = await page.evaluate(() => window.editorAcceptance.store.getState().session.localVersion);
  await buttonSelect.press('Enter');
  await search.waitFor({ state: 'detached' });
  check(
    'W02 selects all real ranges and returns focus without a document transaction',
    JSON.stringify(await selection()) === JSON.stringify(oldRanges()) &&
      (await source()) === fixture &&
      (await edit().evaluate((node) => node === document.activeElement)) &&
      (await page.evaluate(() => window.editorAcceptance.store.getState().session.localVersion)) === version,
  );
  await page.keyboard.insertText('X');
  check('W02 following standard input edits every selected match', (await source()) === fixture.replaceAll('cat', 'X'));
  await shot('w02-standard-multi-edit');
  await undo();
  check('W02 one undo restores exact Markdown after multiple edits', (await source()) === fixture);

  await edit().press('Control+h');
  await replacement.waitFor();
  await query.fill('cat-([0-9]+)');
  await button('正则表达式').click();
  await count(2);
  await page.setViewportSize({ width: 640, height: 560 });
  await palette('dark');
  await query.waitFor();
  check(
    'W02 narrow split keeps the search field usable and every replacement control inside the panel',
    await search.evaluate((panel) => {
      const rect = panel.getBoundingClientRect();
      return (
        panel.querySelector('.cherry-searcher__input').getBoundingClientRect().width >= 90 &&
        [...panel.querySelectorAll('.cherry-searcher__replace-btn')].every((node) => {
          const control = node.getBoundingClientRect();
          return control.left >= rect.left && control.right <= rect.right;
        })
      );
    }),
  );
  await shot('w02-split-dark-regex-640');
  await selectMarkdownDisplay(page, '源码');
  await edit().press('Control+h');
  await replacement.waitFor();
  await count(2);
  await shot('w02-source-dark-regex-640');
  await query.dispatchEvent('compositionstart', { data: '候选' });
  await query.dispatchEvent('keydown', { key: 'Escape', isComposing: true, cancelable: true });
  check('W02 IME candidate Escape does not close the search panel', await search.isVisible());
  await query.dispatchEvent('compositionend', { data: '' });
  await query.fill('[');
  await waitMessage('正则表达式无效');
  check('W02 invalid regex reports its error and disables writes', await button('全部替换（0 项）').isDisabled());
  await query.fill('(?=cat-)');
  await waitMessage('不支持零宽匹配');
  check(
    'W02 zero-width regex rejects whole result without editing',
    (await source()) === fixture && (await button('选中全部匹配').isDisabled()),
  );
  await query.fill('cat-([0-9]+)');
  await count(2);
  await replacement.fill('编号$1');
  // Update the regex and try using the old button in one event task.
  await search.evaluate((panel) => {
    const input = panel.querySelector('.cherry-searcher__input');
    input.value = 'aaa';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    panel.querySelector('[data-action="replaceAll"]').click();
  });
  check('W02 rejects a queued click against a new same-count regex', (await source()) === fixture);
  await count(2);
  await button('全部替换（2 项）').click();
  check(
    'W02 regex replacement is literal and uses only current ranges',
    (await source()) === fixture.replaceAll('aaa', '编号$1'),
  );
  await undo();
  check('W02 regex replacement is a single undo', (await source()) === fixture);
  await query.fill('cat-([0-9]+)');
  await count(2);
  const extension = await page.evaluate(
    async ({ query }) => {
      const { store, mcp } = window.editorAcceptance,
        session = store.getState().session;
      const args = {
        projectId: null,
        noteId: session.noteId,
        sessionId: session.sessionId,
        localVersion: session.localVersion,
        expectedRevision: session.baseRevision,
        query,
      };
      const response = await mcp.handle({
        jsonrpc: '2.0',
        id: 200,
        method: 'tools/call',
        params: { name: 'markdown_search_v1', arguments: args },
      });
      return response.result?.structuredContent;
    },
    { query: { mode: 'regex', text: 'cat-([0-9]+)' } },
  );
  check(
    'W02 real MCP regex worker returns the same fixed matches, without source or hidden UI writes',
    extension?.matches.length === 2 &&
      extension.result.data.source === undefined &&
      extension.matches.map(({ from, to }) => fixture.slice(from, to)).join('|') === 'cat-42|cat-7' &&
      (await source()) === fixture,
  );
  await setDoc('a'.repeat(60000) + '!');
  await query.fill('^(a+)+$');
  await waitMessage('正则查找超时');
  check(
    'W02 pathological regex terminates without blocking the editor or enabling writes',
    await button('全部替换（0 项）').isDisabled(),
  );
  await setDoc(fixture);
  await button('正则表达式').click();
  await query.fill('cat-42 cat-7\n');
  await count(1);
  await replacement.fill('多行\n替换');
  await button('全部替换（1 项）').click();
  check(
    'W02 original multiline query and replacement still work',
    (await source()) === fixture.replace('cat-42 cat-7\n', '多行\n替换'),
  );
  await undo();
  await setDoc('x '.repeat(1001));
  await query.fill('x');
  await count(1001);
  check(
    'W02 rejects 1,001 selections instead of selecting a subset',
    (await buttonSelect.getAttribute('aria-disabled')) === 'true',
  );
  const before = await selection();
  await buttonSelect.evaluate((node) => node.click());
  await waitMessage('最多选择 1000 项');
  check(
    'W02 overflow leaves the complete old selection intact',
    JSON.stringify(await selection()) === JSON.stringify(before),
  );
  await close();

  await setDoc(fixture);
  await mode('compatible');
  await edit().press('Control+h');
  await replacement.waitFor();
  await query.fill('cat');
  await count(9);
  check(
    'W02 compatible textarea keeps ordinary find but visibly blocks multi-selection',
    (await buttonSelect.getAttribute('aria-disabled')) === 'true' &&
      /兼容输入/.test(await buttonSelect.getAttribute('title')),
  );
  await button('下一个').click();
  check(
    'W02 compatible input receives the real single match',
    (await edit().evaluate((node) => node.value.slice(node.selectionStart, node.selectionEnd))) === 'cat',
  );
  await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' });
  await shot('w02-compatible-high-contrast-640');
  await close();
  check(
    'W02 Escape restores the real compatible input focus',
    await edit().evaluate((node) => node === document.activeElement),
  );
  await page.emulateMedia({ forcedColors: 'none', reducedMotion: 'no-preference' });
  await buttonOpen.click();
  await query.waitFor();
  await buttonOpen.click();
  await search.waitFor({ state: 'detached' });
  check(
    'W02 the toolbar Search acts as Cherry’s open/close toggle',
    await edit().evaluate((node) => node === document.activeElement),
  );
  await edit().press('Control+f');
  await query.waitFor();
  await query.press('Control+f');
  await search.waitFor({ state: 'detached' });
  check(
    'W02 repeated Ctrl+F inside the panel closes and returns focus like upstream',
    await edit().evaluate((node) => node === document.activeElement),
  );
  await mode('standard');
  await page.evaluate(() => window.editorAcceptance.renderEditor(true));
  await buttonOpen.click();
  await query.waitFor();
  await query.press('Control+h');
  await replacement.waitFor();
  await query.fill('cat');
  await count(9);
  check(
    'W02 frozen documents can still search but cannot replace or multi-select',
    (await replacement.isDisabled()) &&
      (await button('全部替换（9 项）').isDisabled()) &&
      (await buttonSelect.getAttribute('aria-disabled')) === 'true',
  );
  await close();
}
