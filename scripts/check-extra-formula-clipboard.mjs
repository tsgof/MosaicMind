import assert from 'node:assert/strict';

export async function checkExtraFormulaClipboard({ page, buttons, menu, check, screenshot, snapshot, clipboard, blockLatex, inlineLatex }) {
  const initial = await snapshot();
  const transfer = menu.getByRole('button', { name: '转义', exact: true });
  const code = menu.getByRole('button', { name: '输出代码', exact: true });
  const html = menu.getByRole('button', { name: 'html', exact: true });
  const waitFocus = name => page.waitForFunction(text => document.activeElement?.textContent === text, name);
  async function focusHtml(index) {
    await buttons.nth(index).press('Enter');
    await code.press('ArrowDown');
    await waitFocus('latex');
    await page.keyboard.press('Tab');
    await waitFocus('html');
  }
  for (const [position, [label, expected, index]] of [
    ['反斜杠', `\\${inlineLatex}`, 1], ['$包裹', `$${inlineLatex}$`, 1], ['$$包裹', `$$\n${blockLatex}\n$$`, 2],
  ].entries()) {
    await buttons.nth(index).press('Enter');
    await transfer.press('ArrowDown');
    await waitFocus('反斜杠');
    for (let i = 0; i < position; i++) await page.keyboard.press('Tab');
    await waitFocus(label);
    await page.keyboard.press('Enter');
    await menu.waitFor({ state: 'hidden' });
    assert.equal(await clipboard(), expected, `exact ${label} clipboard output`);
    check(`exact ${label} clipboard output`, true);
    check(`${label} returns focus to the requested formula`, await buttons.nth(index).evaluate(node => node === document.activeElement));
  }
  await buttons.nth(2).press('Enter');
  await transfer.press('ArrowDown');
  const last = menu.getByRole('button', { name: '$$包裹', exact: true });
  check('all wrapping controls fit in narrow high-contrast reading', await last.evaluate(node => {
    const rect = node.getBoundingClientRect();
    return rect.bottom <= innerHeight && rect.right <= innerWidth;
  }));
  await screenshot('08-wrap-narrow');
  await page.keyboard.press('Escape');
  await focusHtml(2);
  await screenshot('09-rich-code');
  await html.evaluate(node => node.click());
  check('script clicks cannot invoke rich copy', await menu.isVisible() && await clipboard() === `$$\n${blockLatex}\n$$`);
  await page.evaluate(() => {
    window.originalClipboardWrite = navigator.clipboard.write;
    navigator.clipboard.write = async () => { throw new Error('synthetic write rejection'); };
  });
  await html.press('Enter');
  await page.getByRole('status').filter({ hasText: '公式富文本复制失败' }).waitFor();
  check('rejected rich copy preserves the previous contents and keeps retry visible',
    await menu.isVisible() && await clipboard() === `$$\n${blockLatex}\n$$`);
  await page.evaluate(() => { navigator.clipboard.write = window.originalClipboardWrite; });
  await html.press('Enter');
  await menu.waitFor({ state: 'hidden' });
  const payload = await page.evaluate(async () => {
    const items = await navigator.clipboard.read();
    const first = items[0];
    const text = await (await first.getType('text/plain')).text();
    const markup = await (await first.getType('text/html')).text();
    const math = new DOMParser().parseFromString(markup, 'text/html').querySelector('math');
    return { count: items.length, text, namespace: math?.namespaceURI, display: math?.getAttribute('display'), fraction: !!math?.querySelector('mfrac') };
  });
  assert.deepEqual(payload, { count: 1, text: blockLatex, namespace: 'http://www.w3.org/1998/Math/MathML', display: 'block', fraction: true });
  check('one rich clipboard item contains native MathML and exact LaTeX fallback', true);
  await focusHtml(3);
  await html.press('Enter');
  await page.getByRole('status').filter({ hasText: '公式富文本复制失败' }).waitFor();
  check('invalid TeX cannot replace the saved rich formula', await clipboard() === blockLatex && await menu.isVisible());
  await page.keyboard.press('Escape');
  assert.deepEqual(await snapshot(), initial);
  check('additional outputs leave source, session version and revision unchanged', true);
}
