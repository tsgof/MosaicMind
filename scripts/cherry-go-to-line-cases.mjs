import assert from 'node:assert/strict';

export const goToLineKey = 'Control+Alt+KeyG';
export const goToLineFixture = 'one\nalpha\nthree\nfour\nfive';

export async function checkGoToLine(page, editor, read, observe) {
  const panel = page.locator('.cm-dialog').filter({ has: page.locator('input[name="line"]') });
  const field = panel.locator('input[name="line"]');
  await editor.press('Control+Home');
  for (const [name, input, before, head] of [
    ['absolute', '3:2', '1', 12], ['relative', '-1', '3', 4],
    ['percentage', '100%', '2', 21], ['invalid', 'abc', '5', 21], ['cancel', null, '5', 21],
  ]) {
    await editor.press(goToLineKey);
    await field.waitFor();
    assert.equal(await field.inputValue(), before);
    assert.ok(await field.evaluate(node => node.ownerDocument.activeElement === node));
    await observe(`${name}-panel`);
    if (input === null) await field.press('Escape');
    else { await field.fill(input); await field.press('Enter'); }
    await panel.waitFor({ state: 'detached' });
    assert.deepEqual(await read(), { source: goToLineFixture, head });
    assert.ok(await editor.evaluate(node => node.ownerDocument.activeElement === node));
    await observe(`${name}-result`);
  }
}
