import assert from 'node:assert/strict';

export const lineEditingFixture = 'one\nalpha 中\n  three\n';
export const lineEditingCases = [
  { name: 'indent', chord: 'Control+BracketRight', label: '整行向右缩进', cap: 'Ctrl+]', from: 5, source: 'one\n  alpha 中\n  three\n', head: 7 },
  { name: 'outdent', chord: 'Control+BracketLeft', label: '整行向左缩进', cap: 'Ctrl+[', from: 14, source: 'one\nalpha 中\nthree\n', head: 12 },
  { name: 'blank-below', chord: 'Control+Enter', label: '在下方插入空行（源码／分栏）', cap: 'Ctrl+Enter', from: 5, source: 'one\nalpha 中\n\n  three\n', head: 12 },
  { name: 'delete-line', chord: 'Control+Shift+KeyK', label: '删除一行', cap: 'Ctrl+⇧+K', from: 5, source: 'one\n  three\n', head: 6 },
];

export async function checkExistingLineEditing(editor, read, observe = () => {}, { host = false } = {}) {
  for (const { name, chord, from, source, head } of lineEditingCases) {
    await editor.press('Control+Home');
    await editor.press('ArrowDown');
    await editor.press('ArrowRight');
    if (name === 'outdent') {
      await editor.press('Control+End');
      for (let i = 0; i < lineEditingFixture.length - from; i++) await editor.press('ArrowLeft');
    }
    const before = { source: lineEditingFixture, head: from };
    assert.deepEqual(await read(), before, `${name} start`);
    await editor.press(chord);
    const actual = await read();
    if (host && name === 'delete-line') {
      // The host's post-delete caret depends on layout; undo must still restore it exactly.
      assert.equal(actual.source, source, name);
    } else assert.deepEqual(actual, { source, head }, name);
    await editor.press('Control+z');
    const undone = await read();
    assert.deepEqual(undone, before, `${name} undo`);
    await observe({ name, chord, before, actual, undone });
  }
}
