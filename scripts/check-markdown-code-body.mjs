import { fixture } from './cherry-code-body-fixture.mjs';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';

const marker = 'const marker = "保持";';
const second = fixture.lastIndexOf(marker);
const replaceSecond = (text) => fixture.slice(0, second) + text + fixture.slice(second + marker.length);

export async function checkCodeBody(page, check, shot) {
  const body = (needle) => page.locator('.preview-code').filter({ hasText: needle });
  const edit = (block) => block.getByRole('button', { name: '编辑代码正文' }).and(page.locator('button:enabled'));
  const group = page.getByRole('group', { name: '代码块原位编辑' });
  const input = group.getByRole('textbox', { name: '代码块正文（实时写回）' });
  const source = () => page.evaluate(() => window.editorAcceptance.store.getState().draft.content.source);
  async function wait(expected) {
    await page.waitForFunction((text) => window.editorAcceptance.store.getState().draft.content.source === text, expected);
  }
  const closed = () => group.waitFor({ state: 'detached' });
  const undo = () => page.getByRole('button', { name: '撤销编辑' }).click();
  await selectMarkdownDisplay(page, '分栏');
  await page.evaluate((text) => {
    const view = window.editorAcceptance.view();
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text } });
  }, fixture);
  await body(marker).nth(1).waitFor();
  const before = body(marker).nth(1), button = edit(before);
  await before.hover();
  await shot('r02-body-01-pencil');
  await button.focus();
  await button.press('Enter');
  await input.waitFor();
  await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === '代码块正文（实时写回）');
  check('original pencil opens a keyboard-focused wrapped CodeMirror overlay with line numbers',
    await group.locator('.cm-lineNumbers').isVisible() && await input.evaluate(node => node.classList.contains('cm-lineWrapping')));
  await shot('r02-body-02-open');
  await input.press('End');
  await page.keyboard.insertText('a');
  check('first ordinary input reaches the authoritative source without applying', (await source()) === replaceSecond(marker + 'a'));
  await page.keyboard.insertText('b');
  check('the next input writes back on the same range while leaving the duplicate alone', (await source()) === replaceSecond(marker + 'ab'));
  await shot('r02-body-03-live-source');
  await input.press('Control+z');
  await closed();
  await wait(fixture);
  check('Ctrl+Z from the overlay uses the normal source typing group', (await source()) === fixture);

  await edit(body(marker).nth(1)).press('Enter');
  await input.waitFor();
  await input.press('Control+a');
  await page.keyboard.insertText('// replacement');
  await wait(replaceSecond('// replacement'));
  check('a full replacement preserves the newline separating the original closer', (await source()).includes('// replacement\n```'));
  await input.press('Escape');
  await closed();
  check('Esc exits without reverting already written text', (await source()) === replaceSecond('// replacement'));
  await undo();
  await wait(fixture);

  await edit(body(marker).nth(1)).press('Enter');
  await input.waitFor();
  await input.press('Control+a');
  await page.keyboard.insertText('```');
  check('a premature closer is rejected without destroying the original fence', (await source()) === fixture && (await input.innerText()).includes('```'));
  await group.getByRole('alert').waitFor();
  await shot('r02-body-04-rejected-fence');
  await page.locator('.markdown-preview-body h1').click();
  check('outside click does not lose rejected input', await input.isVisible());
  await input.press('Control+a');
  await page.keyboard.insertText('// corrected');
  await wait(replaceSecond('// corrected'));
  check('correcting the invalid line immediately resumes writes', (await group.getByRole('alert').count()) === 0);
  await page.locator('.markdown-preview-body h1').click();
  await closed();
  check('outside click closes clean overlay without reversing edits', (await source()) === replaceSecond('// corrected'));
  await undo();
  await wait(fixture);

  const long = body('// long line 1');
  await long.locator('[data-code-folded]').waitFor({ state: 'attached' });
  await edit(long).press('Enter');
  await input.waitFor();
  await long.locator('[data-code-folded]').waitFor({ state: 'detached' });
  check('editing a folded long block expands it and opens the full text', (await input.innerText()).includes('// long line 14'));
  await input.press('Escape');
  await closed();
  await page.setViewportSize({ width: 760, height: 560 });
  await page.evaluate(() => {
    document.documentElement.dataset.theme = 'dark';
    window.editorAcceptance.settings.getState().change({ inputMode: 'compatible' });
  });
  const native = page.locator('textarea.markdown-native-input');
  await native.waitFor();
  const projectEditedLine = () => page.evaluate(position => {
    const view = window.editorAcceptance.view();
    view.dispatch({ selection: { anchor: position } });
  }, second + 6);
  await projectEditedLine();
  await page.waitForFunction(text => document.querySelector('textarea.markdown-native-input')?.value.includes(text), marker);
  await body(marker).nth(1).scrollIntoViewIfNeeded();
  await edit(body(marker).nth(1)).press('Enter');
  await input.waitFor();
  await input.press('End');
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.imeSetComposition', { text: '候选', selectionStart: 0, selectionEnd: 2 });
  const pendingProjection = await native.inputValue();
  check('a composing candidate does not enter either the source or the compatible input',
    (await source()) === fixture && pendingProjection.includes(marker) && !pendingProjection.includes('候选'));
  await cdp.send('Input.insertText', { text: '确认' });
  await cdp.detach();
  await wait(replaceSecond(marker + '确认'));
  check('the completed composition reaches source and compatibility input', (await native.inputValue()).includes(marker + '确认'));
  await shot('r02-body-05-compatibility-dark');
  await page.getByText('预览已更新', { exact: true }).waitFor();
  check('the asynchronous preview refresh preserves focus and the editing view', await input.evaluate(node => node === document.activeElement));
  await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' });
  check('overlay retains a nontransparent border and focus in forced colors', await group.evaluate(node =>
    matchMedia('(forced-colors: active)').matches && getComputedStyle(node).borderTopStyle === 'solid' && node.contains(document.activeElement)));
  await shot('r02-body-06-forced-colors');

  await page.evaluate(() => window.editorAcceptance.view().dispatch({ changes: { from: 0, insert: 'EXT ' } }));
  const conflict = 'EXT ' + replaceSecond(marker + '确认');
  await group.getByRole('alert').filter({ hasText: '已停止实时写回' }).waitFor();
  await input.press('End');
  await page.keyboard.insertText('never write');
  check('a foreign version cannot be silently rebased into the updated document', (await source()) === conflict);
  await input.press('Escape');
  await closed();
  await selectMarkdownDisplay(page, '阅读预览');
  const editButton = page.getByRole('button', { name: '编辑代码正文', exact: true });
  await editButton.first().waitFor({ state: 'detached' });
  check('reading does not expose code editing', !(await editButton.count()));
  await selectMarkdownDisplay(page, '分栏');
  await page.evaluate(() => window.editorAcceptance.renderEditor(true));
  await editButton.first().waitFor({ state: 'detached' });
  check('read-only split does not expose code editing or write', (await source()) === conflict);
}
