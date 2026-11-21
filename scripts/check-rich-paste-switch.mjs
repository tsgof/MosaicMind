import { selectMarkdownDisplay } from './select-markdown-display.mjs';

export async function checkRichPasteSwitch(page, check, screenshot) {
  const getSource = () => page.evaluate(() => window.editorAcceptance.store.getState().draft.content.source);
  const group = page.getByRole('group', { name: '粘贴格式', exact: true });
  const text = group.getByRole('button', { name: '粘贴为纯文本格式' });
  const markdown = group.getByRole('button', { name: '粘贴为 Markdown 格式' });
  const body = () => page.getByRole('textbox', { name: '笔记正文' });
  const undo = () => page.getByRole('button', { name: '撤销编辑', exact: true }).click();
  const rendered = page.locator('.markdown-preview-body');
  const emphasis = rendered.locator('strong').filter({ hasText: '粘贴重点' });
  const original = await getSource();
  const sameFixture = '格式目标\n\n# 格式与双栏验收\n\n末尾原文  \n';
  const paste = async ({ html = '<b>粘贴重点</b>', plain = '粘贴重点', from = 0, to = from } = {}) => {
    await page.evaluate(
      ({ from, to }) =>
        window.editorAcceptance.view().dispatch({ selection: { anchor: from, head: to }, scrollIntoView: true }),
      { from, to },
    );
    await body().evaluate(
      (node, { html, plain }) => {
        node.focus();
        const data = new DataTransfer();
        data.setData('text/html', html);
        if (plain !== null) data.setData('text/plain', plain);
        node.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: data }));
      },
      { html, plain },
    );
  };
  const expectClosed = async (name) => {
    await group.waitFor({ state: 'detached' });
    check(name, (await group.count()) === 0);
  };
  const theme = (value) =>
    page.evaluate((value) => {
      document.documentElement.dataset.theme = value;
    }, value);
  const editorText = (value) =>
    page.evaluate((insert) => {
      const view = window.editorAcceptance.view();
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert },
        selection: { anchor: 0 },
        scrollIntoView: true,
      });
    }, value);

  await page.setViewportSize({ width: 1200, height: 760 });
  await theme('light');
  await selectMarkdownDisplay(page, '分栏');
  const longFixture = sameFixture + '\n' + '滚动中的原文\n'.repeat(120);
  await editorText(longFixture);
  await paste();
  await group.waitFor();
  const scroller = page.locator('.markdown-source .cm-scroller');
  await scroller.evaluate((node) => {
    node.scrollTop = 300;
  });
  await group.waitFor({ state: 'hidden' });
  check(
    'W01 scrolling the insertion out of the viewport hides the bubble',
    await scroller.evaluate((node) => node.scrollTop > 200),
  );
  await scroller.evaluate((node) => {
    node.scrollTop = 0;
  });
  await group.waitFor();
  check(
    'W01 scrolling back restores the same candidate without writing source',
    (await getSource()) === '**粘贴重点**' + longFixture,
  );
  await undo();
  await undo();
  await editorText(sameFixture);
  await paste();
  await group.waitFor();
  check(
    'W01 switches only the selected insertion',
    (await getSource()) === '**粘贴重点**' + sameFixture &&
      (await page
        .evaluate(() => window.editorAcceptance.view().state.selection.main.toJSON())
        .then((range) => range.anchor === 0 && range.head === 8)),
  );
  check(
    'W01 Cherry labels and default order match',
    (await group.locator('button').allTextContents()).join('|') === 'TEXT|Markdown' &&
      (await markdown.getAttribute('aria-pressed')) === 'true',
  );
  const geometry = await group.evaluate((node) => {
    const bubble = node.getBoundingClientRect(),
      editor = node.closest('.cm-editor').getBoundingClientRect();
    return {
      centered: Math.abs((bubble.left + bubble.right) / 2 - (editor.left + editor.right) / 2) < 1,
      width: bubble.width,
      height: bubble.height,
    };
  });
  check(
    'W01 uses original centered 218 × 48 bubble at normal width',
    geometry.centered && geometry.width === 218 && geometry.height === 48,
  );
  await emphasis.waitFor();
  check('W01 rich paste updates the split preview', await emphasis.isVisible());
  await screenshot('w01-split-light-markdown');
  await markdown.click();
  check('W01 current option does not rewrite source', (await getSource()) === '**粘贴重点**' + sameFixture);
  await text.click();
  check(
    'W01 TEXT replaces in place and keeps editor focus',
    (await getSource()) === '粘贴重点' + sameFixture &&
      (await text.getAttribute('aria-pressed')) === 'true' &&
      (await body().evaluate((el) => el === document.activeElement)),
  );
  await emphasis.waitFor({ state: 'detached' });
  check(
    'W01 TEXT renders as plain text in the split preview',
    (await rendered.innerText()).includes('粘贴重点格式目标'),
  );
  await screenshot('w01-split-light-text');
  await markdown.click();
  check(
    'W01 Markdown restores original rich variant without appending',
    (await getSource()) === '**粘贴重点**' + sameFixture,
  );
  await page.keyboard.press('Control+z');
  await expectClosed('W01 undo invalidates the popup');
  check('W01 undo first restores the previous format', (await getSource()) === '粘贴重点' + sameFixture);
  await page.keyboard.press('Control+z');
  check('W01 undo second restores Markdown', (await getSource()) === '**粘贴重点**' + sameFixture);
  await page.keyboard.press('Control+z');
  check('W01 one more undo restores the exact original', (await getSource()) === sameFixture);

  await paste();
  await group.waitFor();
  // Try the old button in the very same tick as a different equal-length selection.
  // React has not had a chance to remove it; the fixed intent must reject it anyway.
  await page.evaluate(() => {
    const button = document.querySelector('.cherry-switch-paste .cherry-text-btn');
    const view = window.editorAcceptance.view();
    view.dispatch({ selection: { anchor: 1, head: 9 } });
    button.click();
  });
  check('W01 stale selection cannot replace any source', (await getSource()) === '**粘贴重点**' + sameFixture);
  await expectClosed('W01 changing the selected range invalidates even the old button');
  await undo();
  await paste();
  await group.waitFor();
  await page.evaluate(() => {
    const button = document.querySelector('.cherry-switch-paste .cherry-text-btn');
    const view = window.editorAcceptance.view();
    view.dispatch({ changes: { from: view.state.doc.length, insert: '后续写入' } });
    button.click();
  });
  await expectClosed('W01 later source changes invalidate the old button');
  check(
    'W01 stale action does not rewrite later edits or the paste',
    (await getSource()) === '**粘贴重点**' + sameFixture + '后续写入',
  );
  await undo();
  await undo();
  await paste({ html: '<span>相同</span>', plain: '相同' });
  check(
    'W01 equivalent text shows no switch',
    (await getSource()) === '相同' + sameFixture && (await group.count()) === 0,
  );
  await undo();
  await paste({ plain: null });
  check(
    'W01 HTML-only never offers a destructive empty variant',
    (await getSource()) === '**粘贴重点**' + sameFixture && (await group.count()) === 0,
  );
  await undo();
  await paste();
  await group.waitFor();
  await page.evaluate(() => {
    const modal = document.createElement('dialog');
    modal.id = 'w01-synthetic-modal';
    const button = document.querySelector('.cherry-switch-paste .cherry-text-btn');
    document.body.append(modal);
    modal.showModal();
    button.click();
    modal.close();
    modal.remove();
  });
  await expectClosed('W01 closes when a modal supersedes the editing surface');
  check('W01 modal blocks an already visible write action', (await getSource()) === '**粘贴重点**' + sameFixture);
  await undo();
  await paste();
  await group.waitFor();
  await body().dispatchEvent('compositionstart', { data: '候选' });
  await expectClosed('W01 dismisses on IME start');
  check('W01 IME start leaves draft intact', (await getSource()) === '**粘贴重点**' + sameFixture);
  await body().dispatchEvent('compositionend', { data: '' });
  await page.waitForFunction(() => !window.editorAcceptance.store.getState().session.composing);
  await undo();

  await page.evaluate(async () => window.editorAcceptance.settings.getState().change({ inputMode: 'compatible' }));
  await paste();
  await group.waitFor({ timeout: 4000 });
  await text.click();
  check('W01 compatible input switches in split mode', (await getSource()) === '粘贴重点' + sameFixture);
  await undo();
  await undo();
  await selectMarkdownDisplay(page, '即时编辑');
  await page.setViewportSize({ width: 640, height: 560 });
  await theme('dark');
  const from = sameFixture.indexOf('末尾原文');
  await paste({ from, to: from + 4 });
  await group.waitFor();
  const rich = sameFixture.replace('末尾原文', '**粘贴重点**'),
    plain = sameFixture.replace('末尾原文', '粘贴重点');
  check(
    'W01 compatible live projects a nonzero, replaced range',
    (await getSource()) === rich &&
      (await body().evaluate(
        (el) => el.tagName === 'TEXTAREA' && el.value.slice(el.selectionStart, el.selectionEnd) === '**粘贴重点**',
      )),
  );
  await page.keyboard.press('Alt+Shift+F10');
  check(
    'W01 keyboard activates visible TEXT focus',
    await text.evaluate((el) => el === document.activeElement && getComputedStyle(el).outlineStyle !== 'none'),
  );
  await page.keyboard.press('Enter');
  check(
    'W01 keyboard switch is a fixed local edit and stays focused',
    (await getSource()) === plain && (await text.evaluate((el) => el === document.activeElement)),
  );
  await screenshot('w01-live-compatible-dark-640');
  await page.emulateMedia({ forcedColors: 'active', contrast: 'more', reducedMotion: 'reduce' });
  check(
    'W01 reduced motion disables the transition',
    await text.evaluate((el) => getComputedStyle(el).transitionProperty === 'none'),
  );
  await screenshot('w01-live-compatible-high-contrast');
  await page.keyboard.press('Tab');
  check(
    'W01 Tab does not accept a paste candidate',
    (await getSource()) === plain && (await markdown.evaluate((el) => el === document.activeElement)),
  );
  await page.keyboard.press('Escape');
  await expectClosed('W01 Escape dismisses without editing');
  check(
    'W01 Escape returns to compatible input',
    (await getSource()) === plain && (await body().evaluate((el) => el === document.activeElement)),
  );
  await undo();
  await undo();
  await paste({ from, to: from + 4 });
  await group.waitFor();
  check(
    'W01 newly pasted content defaults to Markdown, even after TEXT',
    (await getSource()) === rich && (await markdown.getAttribute('aria-pressed')) === 'true',
  );
  await selectMarkdownDisplay(page, '阅读预览');
  await expectClosed('W01 reading mode cannot apply the candidate');
  check('W01 mode change does not write source', (await getSource()) === rich);
  await selectMarkdownDisplay(page, '分栏');
  await undo();
  await page.emulateMedia({ forcedColors: 'none', contrast: 'no-preference', reducedMotion: 'no-preference' });
  await page.evaluate(async () => window.editorAcceptance.settings.getState().change({ inputMode: 'standard' }));
  await theme('dark');
  await page.setViewportSize({ width: 1280, height: 850 });
  await undo();
  const tableAction = page.getByRole('button', { name: '编辑表格', exact: true }).first();
  await tableAction.click();
  const cell = page.getByRole('textbox', { name: '第1行 第1列', exact: true });
  await cell.evaluate((node) => {
    const data = new DataTransfer();
    data.setData('text/html', '<b>表格内粘贴</b>');
    data.setData('text/plain', '表格内粘贴');
    node.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: data }));
  });
  check('W01 never intercepts a visual table field', (await group.count()) === 0 && (await getSource()) === original);
  await page.getByRole('button', { name: '关闭表格编辑', exact: true }).click();
  check('W01 browser fixture restored all source bytes', (await getSource()) === original);
}
