import path from 'node:path';

/** Real browser preedit, with the same control and native undo. This does not
 * claim coverage of a human system IME or its candidate window. */
export async function verifyVectorFieldComposition(page, input, out, check, label) {
  const initial = await input.inputValue(), host = input.locator('..');
  await input.focus(); await input.press('Control+End');
  const witness = await input.elementHandle();
  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send('Input.imeSetComposition', { text: '组合测试', selectionStart: 4, selectionEnd: 4 });
    await page.waitForFunction(node => node.parentElement.querySelector('.vector-field-composition'), witness);
    const secret = await input.getAttribute('type') === 'password';
    const painted = await host.locator('.vector-field-paint').textContent();
    check(`${label} composition paints SVG glyphs and underline over transparent native ink`,
      await input.evaluate(node => getComputedStyle(node).webkitTextFillColor === 'rgba(0, 0, 0, 0)') &&
      (secret ? !painted.includes('组合测试') && painted.includes('••••') : painted.includes('组合测试')));
    await host.locator('.vector-field-caret').evaluateAll(nodes => nodes.forEach(node => { node.style.animation = 'none'; }));
    if (process.argv.includes('--field-composition-negative-control')) await host.locator('.vector-field-paint').evaluate(node => { node.style.visibility = 'hidden'; });
    const before = await host.screenshot();
    await host.locator('.vector-field-paint').evaluate(node => { node.style.visibility = 'hidden'; });
    check(`${label} hidden SVG removes composition pixels without HTML fallback`, !before.equals(await host.screenshot()));
    await host.locator('.vector-field-paint').evaluate(node => { node.style.visibility = ''; });
    await page.screenshot({ path: path.join(out, `field-${label}-composition.png`) });
    await cdp.send('Input.insertText', { text: '组合测试' });
    await page.waitForFunction(({ node, initial }) => node.value === initial + '组合测试' && !node.parentElement.hasAttribute('data-composing'), { node: witness, initial });
    await input.press('Control+z');
    await page.waitForFunction(({ node, initial }) => node.value === initial, { node: witness, initial });
    check(`${label} composition commit and undo preserve the original input instance`, await input.evaluate((node, original) => node === original, witness));
  } finally { await cdp.detach(); }
}

export async function verifyVectorFieldCompositionFixture(page, out, check) {
  const fixture = page.locator('#vector-form-fixture');
  await fixture.evaluate(node => { node.hidden = false; });
  const password = page.getByLabel('测试密码', { exact: true });
  await password.fill('synthetic-');
  await verifyVectorFieldComposition(page, password, out, check, 'password');
  const textarea = page.getByLabel('测试多行', { exact: true });
  await textarea.fill('第一行\n第二行 native ');
  await verifyVectorFieldComposition(page, textarea, out, check, 'textarea');
  await page.emulateMedia({ forcedColors: 'active' });
  await verifyVectorFieldComposition(page, textarea, out, check, 'textarea-contrast');
  await page.emulateMedia({ forcedColors: 'none' });
  await fixture.evaluate(node => { node.hidden = true; });
}
