import assert from 'node:assert/strict';

// Validate End without fixing the number of ArrowUp steps to today's menu size.
export async function focusWritingMenuItemFromEnd(page, trigger, target) {
  await trigger.press('End');
  const { count, atEnd } = await target.evaluate(element => {
    const options = [...element.closest('.markdown-writing-options').querySelectorAll('button:not(:disabled)')];
    return { count: options.length, atEnd: document.activeElement === options.at(-1) };
  });
  assert.ok(atEnd, 'End must focus the last available menu action');
  for (let steps = 0; steps < count; steps++) {
    if (await target.evaluate(element => element === document.activeElement)) return;
    await page.keyboard.press('ArrowUp');
  }
  assert.fail('ArrowUp must reach the named action from End');
}
