import { openPageEditorOptions } from './page-appearance-controls.mjs';
import { checkSplitLineCursors } from './check-split-line-cursors.mjs';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';
import { waitForSavedMarkdown } from './wait-for-saved-markdown.mjs';
import { checkLineShortcuts, checkSelectLineShortcut, lineShortcutCases, lineShortcutFixture, readLineShortcutEditor } from './cherry-line-shortcut-cases.mjs';
import { checkExistingLineEditing, lineEditingFixture } from './cherry-line-editing-cases.mjs';
import { bindLinkShortcut, checkLinkShortcut, linkShortcut, linkShortcutBinding } from './check-markdown-link-shortcut.mjs';
import { bindResourceShortcut, checkResourceShortcut, resourceBinding, resourceChord, resourceDialog } from './check-markdown-resource-shortcut.mjs';
import { checkAltBindings, checkAltSizeActions } from './check-markdown-alt-shortcuts.mjs';
import { checkWordShortcuts, readWordState, wordFixture } from './cherry-word-shortcut-cases.mjs';

export async function checkNativeShortcuts(page, { restart, check, shot }) {
  const button = name => page.getByRole('button', { name, exact: true });
  const dialog = page.getByRole('dialog', { name: '快捷键设置' });
  const help = button('快捷键帮助');
  const editor = page.locator('textarea.markdown-native-input');
  const source = () => page.locator('.cm-content').evaluate(node => node.cmTile.root.view.state.doc.toString());
  const chord = 'Control+Shift+Digit2';
  const find = page.locator('.markdown-find');
  const replacement = find.locator('.cherry-searcher__replace-input');
  const searchKeys = [['当前文档查找', 'Ctrl+F', 3], ['当前文档替换', 'Ctrl+H', 4]];
  if (!await page.locator('.cm-editor').count()) {
    if (restart) {
      const show = button('显示导航');
      if (!await page.locator('.note-list-item').first().isVisible() && await show.isVisible()) await show.click();
      await page.locator('.note-list-item').first().click();
    } else await page.getByText('新建笔记', { exact: true }).click();
  }
  await selectMarkdownDisplay(page, '源码');
  if (!restart) {
    await openPageEditorOptions(page);
    await page.getByRole('combobox', { name: '正文输入方式' }).selectOption('compatible');
    await button('页面与阅读').click();
    await editor.fill('alpha');
    await waitForSavedMarkdown(page, 'alpha');
    await help.click();
    await button('录入二级标题快捷键：未绑定').press('Enter');
    const recorder = button('正在录入二级标题快捷键');
    await recorder.press(chord);
    check('candidate leaves synthetic source untouched', await source() === 'alpha');
    await shot('shortcut-candidate');
    await recorder.press('Enter');
    for (const [name, initial, digit] of searchKeys) {
      await button(`录入${name}快捷键：${initial}`).press('Enter');
      const field = button(`正在录入${name}快捷键`);
      await field.press(`Control+Shift+Digit${digit}`); await field.press('Enter');
    }
    await bindLinkShortcut(page, shot);
    await bindResourceShortcut(page, shot);
  } else await help.click();
  await button('录入二级标题快捷键：Ctrl+Shift+2').waitFor();
  for (const [name, , digit] of searchKeys) await button(`录入${name}快捷键：Ctrl+Shift+${digit}`).waitFor();
  await button(linkShortcutBinding).waitFor();
  await button(resourceBinding).waitFor();
  if (restart) {
    await button('启用自定义快捷键').waitFor();
    await dialog.press('Escape');
    await editor.press('Control+a'); await editor.press(chord);
    await editor.press(linkShortcut);
    await editor.press(resourceChord);
    check('disabled resource shortcut does not open a batch after restart', !await resourceDialog(page).isVisible());
    check('restart restores disabled switch, stored binding and original source', await source() === 'alpha');
    await editor.press('Control+Shift+Digit3');
    check('disabled custom find does not open the panel', !await find.isVisible());
    await editor.press('Control+f'); await find.waitFor();
    await editor.press('Control+h'); await replacement.waitFor();
    check('disabled shortcuts restore fixed defaults after restart', await replacement.isVisible());
    await page.keyboard.press('Escape');
    await help.click(); await button('启用自定义快捷键').click();
  }
  await dialog.press('Escape');
  check('Escape closes the panel and returns to its opener', await help.evaluate(node => node === document.activeElement));
  await checkResourceShortcut(page, editor, { shot, prefix: restart ? 'restart-resource' : 'native-resource', insert: !restart });
  check('resource shortcut requires explicit confirmation and preserves the selected source', await source() === 'alpha');
  await checkLinkShortcut(page, editor, { check, shot, prefix: 'link-shortcut-compatible', async onInsert(expected) {
    await waitForSavedMarkdown(page, expected);
    check('the exact link template persists through SQLite', true);
  } });
  await editor.press('Control+a'); await editor.press(chord);
  check('bound heading applies through compatible input', await source() === '## alpha');
  await editor.press('Control+z');
  check('one undo restores exact Markdown', await source() === 'alpha');
  await editor.press('Control+f'); await editor.press('Control+h');
  check('old search keys no longer open the panel when rebound', !await find.isVisible());
  await editor.press('Control+Shift+Digit3'); await find.waitFor();
  check('rebound find opens only find', !await replacement.isVisible());
  await editor.press('Control+Shift+Digit4'); await replacement.waitFor();
  check('rebound replace opens replace without editing source', await source() === 'alpha');
  await shot('shortcut-rebound-replace');
  await page.keyboard.press('Escape'); await find.waitFor({ state: 'hidden' });
  await checkAltBindings(page, shot, { restart });
  await checkAltSizeActions(page, editor, async (name, run) => { await run(); check(name, true); });
  await waitForSavedMarkdown(page, 'alpha');
  await editor.fill(wordFixture);
  await checkWordShortcuts(editor, () => readWordState(page), async name => { await shot(name); check(name, true); },
    restart ? 'word-shortcuts-restart' : 'word-shortcuts-native', { composition: true });
  await editor.fill('alpha');
  await waitForSavedMarkdown(page, 'alpha');
  if (!restart) {
    await help.click(); await button('禁用自定义快捷键').click();
    await button('启用自定义快捷键').waitFor();
    await shot('shortcut-disabled');
    await dialog.press('Escape');
    await editor.fill(lineEditingFixture);
    await checkExistingLineEditing(editor, () => readLineShortcutEditor(page), ({ name }) => {
      check(`existing builtin ${name} restores exact content and caret on undo`, true);
    }, { host: true });
    await editor.fill(lineShortcutFixture);
    await checkLineShortcuts(editor, () => readLineShortcutEditor(page), async id => {
      check(`Cherry builtin ${id} works with custom keys disabled`, true);
      await shot(`shortcut-line-${id}`);
      if (id === 'move-down') {
        await waitForSavedMarkdown(page, lineShortcutCases.find(item => item.id === id).source);
        check('moving a line persists the exact Markdown through SQLite', true);
      }
    });
    check('the three builtin edits undo back to the original line order', await source() === lineShortcutFixture);
    await checkSelectLineShortcut(editor, page, async () => {
      check('Ctrl+L selects the full native line without changing the Markdown', true);
      await shot('shortcut-select-line');
    });
    await checkSplitLineCursors(page, { check, shot });
    await editor.fill('alpha');
    await waitForSavedMarkdown(page, 'alpha');
  }
}
