import assert from 'node:assert/strict';

export const lineShortcutFixture = 'one\nalpha 中\nthree\n';
export const lineShortcutCases = [
  { id: 'copy', key: 'Control+Shift+KeyD', label: '复制并粘贴一行', source: 'one\nalpha 中\nalpha 中\nthree\n', head: 13 },
  { id: 'move-up', key: 'Control+Shift+ArrowUp', label: '与上行互换', source: 'alpha 中\none\nthree\n', head: 1 },
  { id: 'move-down', key: 'Control+Shift+ArrowDown', label: '与下行互换', source: 'one\nthree\nalpha 中\n', head: 11 },
];

export async function placeLineShortcutCaret(editor) {
  await editor.press('Control+Home'); await editor.press('ArrowDown'); await editor.press('ArrowRight');
}

export const readLineShortcutEditor = page => page.locator('.cm-content').evaluate(node => {
  const { doc, selection } = node.cmTile.root.view.state;
  return { source: doc.toString(), head: selection.main.head };
});

export async function checkLineShortcuts(editor, read, observe = () => {}, place = () => placeLineShortcutCaret(editor)) {
  for (const { id, key, source, head } of lineShortcutCases) {
    await place();
    assert.deepEqual(await read(), { source: lineShortcutFixture, head: 5 });
    await editor.press(key);
    assert.deepEqual(await read(), { source, head }, id);
    await observe(id);
    await editor.press('Control+z');
    assert.deepEqual(await read(), { source: lineShortcutFixture, head: 5 }, `${id} undo`);
  }
}

export const readLineSelection = page => page.locator('.cm-content').evaluate(node => {
  const { doc, selection } = node.cmTile.root.view.state;
  return { source: doc.toString(), ranges: selection.ranges.map(range => [range.from, range.to]) };
});

export async function checkSelectLineShortcut(editor, page, observe = () => {}, place = () => placeLineShortcutCaret(editor)) {
  await place();
  assert.deepEqual(await readLineSelection(page), { source: lineShortcutFixture, ranges: [[5, 5]] });
  for (let i = 0; i < 2; i++) {
    await editor.press('Control+KeyL');
    assert.deepEqual(await readLineSelection(page), { source: lineShortcutFixture, ranges: [[4, 12]] });
    const nativeText = await editor.evaluate(node => node instanceof HTMLTextAreaElement
      ? node.value.slice(node.selectionStart, node.selectionEnd) : null);
    if (nativeText !== null) assert.equal(nativeText, 'alpha 中\n');
  }
  await observe();
}
