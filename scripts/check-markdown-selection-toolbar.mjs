import { selectMarkdownDisplay } from './select-markdown-display.mjs';

const toolbar = '.markdown-selection-toolbar';
const source = page => page.evaluate(() => window.editorAcceptance.store.getState().draft.content.source);
const waitForSource = (page, expected) => page.waitForFunction(expected => window.editorAcceptance.store.getState().draft.content.source === expected, expected);
const frame = page => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));

export async function checkSelectionToolbar(page, check, screenshot) {
  if (process.argv.includes('--selection-negative-control')) {
    // Disable the real format transaction, not the assertion or fixture.
    let intercepted = false;
    await page.route('**/src/editor/cherry/MarkdownSelectionToolbar.tsx*', async route => {
      const response = await route.fetch(), original = await response.text();
      const body = original.replace(/\brun\(\{\s*kind:\s*["']basic["'],\s*command\s*\}\);/, 'void command;');
      intercepted ||= body !== original;
      await route.fulfill({ response, body });
    });
    await page.reload();
    if (!intercepted) throw new Error('Selection negative control did not intercept the format call');
  }
  if (process.argv.includes('--selection-negative-stale-dom')) {
    // Restore the old suppression so CM can keep a cached projected range.
    let intercepted = false;
    await page.route(/\/src\/editor\/nativeMarkdownSession\.ts(?:\?.*)?$/u, async route => {
      const response = await route.fetch(), original = await response.text();
      const body = original.replace(/if \(this\.live && this\.composing\) \{\s*event\.stopImmediatePropagation\(\);\s*return;\s*\}\s*if \(this\.live\) clearProjectedDomSelection\(this\.view\);/u,
        'if (this.live) event.stopImmediatePropagation();');
      intercepted ||= body !== original;
      await route.fulfill({ response, body });
    });
    await page.reload();
    if (!intercepted) throw new Error('Selection negative control did not restore stale DOM suppression');
  }
  const original = await source(page), word = '格式目标';
  const bar = page.locator(toolbar);
  const firstLine = async () => {
    await page.getByRole('textbox', { name: '笔记正文', exact: true }).focus();
    await page.keyboard.press('Control+Home');
    await page.keyboard.press('Shift+End');
  };
  const selection = () => page.evaluate(() => {
    const { main } = window.editorAcceptance.view().state.selection;
    return [main.anchor, main.head];
  });
  await selectMarkdownDisplay(page, '源码');
  const box = await page.locator('.cm-content .cm-line').first().boundingBox();
  await page.mouse.move(box.x + 1, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + 130, box.y + box.height / 2, { steps: 8 });
  await page.mouse.up();
  await bar.waitFor({ state: 'visible' });
  check('pointer selection opens compact toolbar without stealing editor focus',
    (await selection()).join() === `0,${word.length}` && await page.evaluate(() => document.activeElement.matches('.cm-content')) && await bar.getByRole('button').count() === 4);
  await screenshot('selection-pointer-standard-dark');
  await bar.getByRole('button', { name: '加粗', exact: true }).click();
  await frame(page);
  check('selection write uses the expected exact Markdown and leaves unrelated source untouched',
    await source(page) === original.replace(word, `**${word}**`));
  await screenshot('selection-bold-applied');
  await page.keyboard.press('Control+z');
  await waitForSource(page, original);
  check('one editor undo restores the exact entire source and selection', (await selection()).join() === `0,${word.length}`);

  await firstLine();
  check('keyboard selection alone does not pop up the toolbar', await bar.count() === 0);
  await page.keyboard.press('Alt+F10');
  await bar.waitFor({ state: 'visible' });
  check('Alt+F10 focuses the first action', await bar.getByRole('button', { name: '加粗', exact: true }).evaluate(node => document.activeElement === node));
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  check('More is reachable by keyboard and focuses first extra action', await bar.getByRole('button', { name: '删除线', exact: true }).evaluate(node => document.activeElement === node));
  await screenshot('selection-keyboard-more');
  await page.keyboard.press('Escape');
  check('Escape restores source focus and preserves selection and source', await bar.count() === 0 && (await selection()).join() === `0,${word.length}` && await source(page) === original && await page.evaluate(() => document.activeElement.matches('.cm-content')));

  await page.keyboard.press('Alt+F10');
  await bar.waitFor({ state: 'visible' });
  await page.evaluate(() => window.editorAcceptance.view().dispatch({ selection: { anchor: 0 } }));
  await bar.waitFor({ state: 'detached' });
  check('a changed selection invalidates the menu without writing', await source(page) === original);
  const rejected = async (from, to, message) => {
    await page.evaluate(([from, to]) => {
      const view = window.editorAcceptance.view();
      view.focus(); view.dispatch({ selection: { anchor: from, head: to }, scrollIntoView: true });
    }, [from, to]);
    await page.keyboard.press('Alt+F10');
    await frame(page);
    check(message, await bar.count() === 0 && await source(page) === original);
  };
  await rejected(0, word.length + 3, 'multiline selections do not activate inline actions');
  const code = original.indexOf('flowchart');
  await rejected(code, code + 9, 'fenced code cannot activate prose formatting');
  await rejected(word.length + 1, word.length + 2, 'blank-line selection does not activate formatting');
  await rejected(0, 0, 'caret alone does not activate formatting');
  await page.evaluate(() => window.editorAcceptance.multiSelect());
  await page.keyboard.press('Alt+F10');
  check('multiple real selection ranges do not activate the toolbar', await bar.count() === 0 && await page.evaluate(() => window.editorAcceptance.view().state.selection.ranges.length === 2));

  const url = 'https://example.com';
  await page.evaluate(url => {
    const view = window.editorAcceptance.view(), insert = `[格式目标](${url})`, from = '[格式目标]('.length;
    view.dispatch({ changes: { from: 0, to: 4, insert }, selection: { anchor: from, head: from + url.length } });
  }, url);
  await waitForSource(page, original.replace(word, `[${word}](${url})`));
  await page.keyboard.press('Alt+F10');
  check('existing link URLs are not offered prose actions', await bar.count() === 0);
  await page.keyboard.press('Control+z');
  await waitForSource(page, original);

  await firstLine();
  await page.keyboard.press('Alt+F10');
  await bar.waitFor({ state: 'visible' });
  await page.evaluate(() => window.editorAcceptance.renderEditor(true));
  await bar.waitFor({ state: 'detached' });
  await page.waitForFunction(() => window.editorAcceptance.view().state.readOnly);
  await page.keyboard.press('Alt+F10');
  check('freezing the same host removes available writes', await bar.count() === 0 && await source(page) === original && await page.evaluate(() => window.editorAcceptance.view().state.readOnly));
  await page.evaluate(() => window.editorAcceptance.renderEditor(false));
  await page.waitForFunction(() => !window.editorAcceptance.view().state.readOnly);


  await page.setViewportSize({ width: 720, height: 650 });
  await page.evaluate(async () => {
    document.documentElement.dataset.theme = 'light';
    await window.editorAcceptance.settings.getState().change({ inputMode: 'compatible' });
  });
  await selectMarkdownDisplay(page, '分栏');
  const native = page.locator('textarea.markdown-native-input');
  await native.waitFor({ state: 'visible' });
  await frame(page);
  // A projected desktop selection may remain during a keyboard/focus handoff.
  // Reproduce a nonempty readonly highlight while only the textarea owns focus.
  const cleared = await native.evaluate(input => {
    input.focus();
    const cm = input.closest('.cm-editor'), domSelection = document.getSelection();
    const line = cm.querySelector('.cm-content .cm-line');
    domSelection.selectAllChildren(line);
    if (!domSelection.toString()) throw new Error('Expected a nonempty projected selection');
    document.dispatchEvent(new Event('selectionchange'));
    return document.activeElement === input && domSelection.toString() === '';
  });
  check('compatible input clears a stale readonly highlight without losing focus', cleared);
  await firstLine();
  check('Shift+End selects the first source line in both the textarea and editor', (await selection()).join() === `0,${word.length}` &&
    await native.evaluate(input => input.selectionStart === 0 && input.selectionEnd === input.value.length));
  await page.keyboard.press('Alt+F10');
  await bar.waitFor({ state: 'visible' });
  const panel = await page.locator('.markdown-source').boundingBox(), placement = await bar.boundingBox();
  check('compatible narrow split toolbar clamps inside the source pane', !!placement && placement.x >= panel.x && placement.x + placement.width <= panel.x + panel.width);
  await screenshot('selection-compatible-narrow-light');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await waitForSource(page, original.replace(word, `*${word}*`));
  check('keyboard action writes once and returns compatible textarea focus', await native.evaluate(node => document.activeElement === node));
  await page.keyboard.press('Control+z');
  await waitForSource(page, original);
  check('compatible editing shares exact one-step undo', (await selection()).join() === `0,${word.length}`);

  await firstLine();
  await page.keyboard.press('Alt+F10');
  await bar.waitFor({ state: 'visible' });
  await native.evaluate(node => {
    // Same task, before the textarea selectionchange can reach CodeMirror.
    node.setSelectionRange(1, 1);
    document.querySelector('.markdown-selection-toolbar [aria-label="加粗"]').click();
  });
  await bar.waitFor({ state: 'detached' });
  check('stale native selection cannot apply a click before synchronization', await source(page) === original);

  await firstLine();
  await native.dispatchEvent('compositionstart', { data: '' });
  await page.keyboard.press('Alt+F10');
  await frame(page);
  check('composition keeps compatible input focused and hides selection actions', await bar.count() === 0 && await native.evaluate(node => document.activeElement === node) && await source(page) === original);
  await native.dispatchEvent('compositionend', { data: '' });
  await frame(page);
  await selectMarkdownDisplay(page, '即时编辑');
  await page.keyboard.press('Alt+F10');
  check('live mode has no second selection toolbar', await bar.count() === 0);
  await selectMarkdownDisplay(page, '阅读预览');
  await page.keyboard.press('Alt+F10');
  check('reading mode has no selection writes', await bar.count() === 0 && await source(page) === original);
}
