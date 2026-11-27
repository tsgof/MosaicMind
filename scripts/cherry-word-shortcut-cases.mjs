import assert from 'node:assert/strict';

export const wordFixture = 'one alpha';
export const wordCases = [
  { label: '按词语向左选中', cap: 'Ctrl+⇧+←', start: 'Control+End', chord: 'Control+Shift+ArrowLeft', range: [9, 4] },
  { label: '按词语向右选中', cap: 'Ctrl+⇧+→', start: 'Control+Home', chord: 'Control+Shift+ArrowRight', range: [0, 3] },
  { label: '按词语删除', cap: 'Ctrl+Backspace', start: 'Control+End', chord: 'Control+Backspace', range: [4, 4], source: 'one ' },
];

export function readWordState(page, upstream = false) {
  return page.locator('.cm-content').first().evaluate((node, upstream) => {
    const { doc, selection } = (upstream ? window.cherry.editor.editor.view : node.cmTile.root.view).state;
    return { source: doc.toString(), range: [selection.main.anchor, selection.main.head] };
  }, upstream);
}

export async function checkWordShortcuts(editor, read, shot, prefix, { frozen = false, composition = false } = {}) {
  for (const [index, { label, start, chord, range, source }] of wordCases.entries()) {
    await editor.press(start);
    const position = start === 'Control+Home' ? 0 : wordFixture.length;
    const before = { source: wordFixture, range: [position, position] };
    assert.deepEqual(await read(), before, `${label}: starting caret`);
    if (composition) {
      await editor.dispatchEvent('keydown', { key: chord.split('+').at(-1), ctrlKey: true,
        shiftKey: chord.includes('Shift'), isComposing: true, bubbles: true, cancelable: true });
      assert.deepEqual(await read(), before, `${label}: composing key`);
    }
    await editor.press(chord);
    const expected = frozen && source ? before : { source: source ?? wordFixture, range };
    assert.deepEqual(await read(), expected, label);
    await shot(`${prefix}-${index}`);
    if (source && !frozen) {
      await editor.press('Control+z');
      assert.deepEqual(await read(), before, `${label}: one undo`);
    }
  }
}
