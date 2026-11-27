import assert from 'node:assert/strict';
import { lineShortcutFixture as fixture } from './cherry-line-shortcut-cases.mjs';

async function point(editor, offset) {
  return editor.evaluate((node, position) => {
    const view = window.cherry?.editor.editor.view ?? node.cmTile.root.view;
    const rect = view.coordsAtPos(position);
    if (!rect) throw new Error(`Markdown offset ${position} is not visible`);
    return { x: rect.left, y: (rect.top + rect.bottom) / 2 };
  }, offset);
}

export async function dragMarkdownRectangle(page, editor, from = 1, to = 14) {
  await altDrag(page, await point(editor, from), await point(editor, to));
}

export async function altDrag(page, start, end) {
  await page.keyboard.down('Alt');
  try {
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    try { await page.mouse.move(end.x, end.y, { steps: 8 }); }
    finally { await page.mouse.up(); }
  } finally { await page.keyboard.up('Alt'); }
}

export async function checkMouseSelections(page, editor, read, report, name) {
  await editor.press('Control+Home'); await editor.press('ArrowRight');
  const clicked = await point(editor, 14);
  await page.keyboard.down('Control');
  try { await page.mouse.click(clicked.x, clicked.y); }
  finally { await page.keyboard.up('Control'); }
  const click = { source: fixture, ranges: [[1, 1], [14, 14]] };
  assert.deepEqual(await read(), click);
  await report(`${name}-point-cursors`, click);

  const rectangle = { source: fixture, ranges: [[1, 2], [5, 6], [13, 14]] };
  for (const [direction, from, to] of [['forward', 1, 14], ['reverse', 14, 1]]) {
    await dragMarkdownRectangle(page, editor, from, to);
    assert.deepEqual(await read(), rectangle);
    await report(`${name}-rectangle-${direction}`, rectangle);
  }
  await editor.press('Shift+Digit1');
  assert.equal((await read()).source, 'o!e\na!pha 中\nt!ree\n');
  await report(`${name}-replace-rectangle`, await read());
  await editor.press('Control+z');
  assert.deepEqual(await read(), rectangle);
  await report(`${name}-undo-rectangle`, rectangle);
  await editor.press('Escape');
  assert.equal((await read()).ranges.length, 1);
}
