import assert from 'node:assert/strict';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';

export const linkShortcut = 'Control+Shift+KeyY';
export const linkShortcutLabel = '插入链接模板';
export const linkShortcutBinding = `录入${linkShortcutLabel}快捷键：Ctrl+Shift+Y`;

export async function bindLinkShortcut(page, shot) {
  const button = name => page.getByRole('button', { name, exact: true });
  await button(`录入${linkShortcutLabel}快捷键：未绑定`).press('Enter');
  const recorder = button(`正在录入${linkShortcutLabel}快捷键`);
  await recorder.press('Control+b');
  await page.getByText('Ctrl+B 已用于加粗。', { exact: true }).waitFor();
  await recorder.press(linkShortcut);
  await shot('link-shortcut-candidate');
  await recorder.press('Enter');
  await button(linkShortcutBinding).waitFor();
  await button('录入删除线快捷键：未绑定').press('Enter');
  const strike = button('正在录入删除线快捷键');
  await strike.press(linkShortcut);
  await page.getByText(`Ctrl+Shift+Y 已用于${linkShortcutLabel}。`, { exact: true }).waitFor();
  await strike.press('Enter');
  await strike.press('Escape');
  await button('录入删除线快捷键：未绑定').waitFor();
}

export async function checkLinkShortcut(page, editor, { check, shot, prefix, exhaustive = false, onInsert = () => {} }) {
  const read = () => page.locator('.cm-content').evaluate(node => {
    const { doc, selection } = node.cmTile.root.view.state;
    const { from, to } = selection.main;
    return { source: doc.toString(), range: [from, to] };
  });
  await editor.focus();
  await page.keyboard.press('Control+a');
  const prior = await read();
  assert.equal(prior.source, 'alpha');
  assert.deepEqual(prior.range, [0, prior.source.length], `${prefix}: Ctrl+A selects the source before insertion`);
  if (exhaustive) {
    await editor.dispatchEvent('keydown', { key: 'Y', code: 'KeyY', ctrlKey: true, shiftKey: true, keyCode: 89,
      isComposing: true, bubbles: true, cancelable: true });
    assert.deepEqual(await read(), prior);
    check(`${prefix} composing key does not insert`, true);
  }
  await page.keyboard.press(linkShortcut);
  const expected = '[alpha](http://url.com) ';
  assert.deepEqual(await read(), { source: expected, range: [0, expected.length] });
  check(`${prefix} inserts and selects the Cherry template immediately`, !(await page.getByLabel('链接地址', { exact: true }).count()));
  await shot(`${prefix}-insert`);
  await onInsert(expected);
  await page.keyboard.press('Control+z');
  assert.deepEqual(await read(), prior);
  check(`${prefix} restores source and selection in one undo`, true);
  if (!exhaustive) return;
  const press = () => page.keyboard.press(linkShortcut);
  for (const [initial, result] of [
    ['https://example.test/guide', '[超链接](https://example.test/guide)'], ['', '[超链接](http://url.com) '],
    ['[已有](https://example.test/)', null], ['第一行\n第二行', null], ['`代码`', null],
  ]) {
    await editor.fill(initial);
    await editor.press('Control+a');
    const before = await read();
    assert.equal(before.source, initial);
    assert.deepEqual(before.range, [0, initial.length], `${prefix}: Ctrl+A selects the fixture`);
    await press();
    assert.equal((await read()).source, result ?? initial);
    if (result) {
      await editor.press('Control+z');
      assert.deepEqual(await read(), before);
    }
  }
  check(`${prefix} URL, empty, existing link, code and multiline cases`, true);
  await selectMarkdownDisplay(page, '源码');
  await editor.fill('alpha');
}
