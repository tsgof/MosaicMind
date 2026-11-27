import assert from 'node:assert/strict';
import { readLineSelection } from './cherry-line-shortcut-cases.mjs';

export const occurrenceFixture = 'alpha beta\nalpha gamma\nalpha';
export const occurrenceKey = 'Control+KeyD';

export async function checkNextOccurrence(editor, read, observe) {
  await editor.press('Control+Home');
  await editor.press('ArrowRight');
  const ranges = [[0, 5], [11, 16], [23, 28]];
  for (let count = 1; count <= 4; count++) {
    await editor.press(occurrenceKey);
    const actual = await read();
    assert.deepEqual(actual, { source: occurrenceFixture, ranges: ranges.slice(0, count) });
    await observe(`occurrence-${count}`, actual);
  }
  await editor.press('Shift+Digit1');
  const edited = await read();
  assert.equal(edited.source, '! beta\n! gamma\n!');
  await observe('occurrence-replace', edited);
  await editor.press('Control+z');
  assert.deepEqual(await read(), { source: occurrenceFixture, ranges });
  await observe('occurrence-undo', await read());
  await editor.press('Escape');
  assert.equal((await read()).ranges.length, 1);
}

export async function checkProductNextOccurrence(page, editor, observe) {
  await editor.fill(occurrenceFixture);
  await checkNextOccurrence(editor, () => readLineSelection(page), observe);
}
