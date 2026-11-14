import path from 'node:path';

export async function visibleNativeText(page, target, check, label) {
  await target.blur();
  const originalStyle = await target.getAttribute('style');
  // Forced colors may replace a transparent ink declaration. Freeze the actual
  // system colors for both images before hiding only ink in the negative image.
  await target.evaluate(n => {
    if (!matchMedia('(forced-colors: active)').matches) return;
    const css = getComputedStyle(n), color = css.color, background = css.backgroundColor;
    n.style.color = color; n.style.backgroundColor = background; n.style.forcedColorAdjust = 'none';
  });
  if (process.argv.includes('--native-text-negative-control')) await target.evaluate(n => { n.style.webkitTextFillColor = 'transparent'; n.style.textShadow = 'none'; });
  const before = await target.screenshot({ animations: 'disabled' });
  await target.evaluate(n => { n.style.webkitTextFillColor = 'transparent'; n.style.textShadow = 'none'; });
  check(`${label}: visible native glyph pixels`, !before.equals(await target.screenshot({ animations: 'disabled' })));
  await target.evaluate((n, style) => { if (style === null) n.removeAttribute('style'); else n.setAttribute('style', style); }, originalStyle);
}

/** CDP composition exercises browser events, never certifies a real system IME. */
export async function nativeComposition(page, editor, out, check, label) {
  await editor.focus(); await page.keyboard.press('Control+End');
  const read = node => node instanceof HTMLTextAreaElement || node instanceof HTMLInputElement ? node.value : node.classList.contains('cm-content') ? node.cmTile.root.view.state.doc.toString() : node.textContent;
  const original = await editor.evaluate(read);
  const cdp = await page.context().newCDPSession(page);
  await editor.evaluate(node => { window.nativeCompositionWitness = node; });
  try {
    await cdp.send('Input.imeSetComposition', { text: '组合测试', selectionStart: 4, selectionEnd: 4 });
    check(`${label}: preedit remains visible on the original native session`, await editor.evaluate(node => {
      const css = getComputedStyle(node), text = node instanceof HTMLTextAreaElement || node instanceof HTMLInputElement ? node.value : node.textContent;
      return node === window.nativeCompositionWitness && text.includes('组合测试') && css.opacity !== '0' && css.webkitTextFillColor !== 'rgba(0, 0, 0, 0)';
    }));
    await cdp.send('Input.imeSetComposition', { text: '组合测试', selectionStart: 1, selectionEnd: 3 });
    check(`${label}: composition selection remains native`, await editor.evaluate(node => node instanceof HTMLInputElement || node instanceof HTMLTextAreaElement ? node.value.slice(node.selectionStart, node.selectionEnd) === '合测' : getSelection().toString() === '合测'));
    await page.screenshot({ path: path.join(out, `native-composition-${label}.png`) });
    await cdp.send('Input.insertText', { text: '组合测试' });
    await page.waitForFunction(node => (node instanceof HTMLInputElement || node instanceof HTMLTextAreaElement ? node.value : node.classList.contains('cm-content') ? node.cmTile.root.view.state.doc.toString() : node.textContent).endsWith('组合测试'), await editor.elementHandle());
    await page.keyboard.press('Control+z');
    await page.waitForFunction(({ node, text }) => (node instanceof HTMLInputElement || node instanceof HTMLTextAreaElement ? node.value : node.classList.contains('cm-content') ? node.cmTile.root.view.state.doc.toString() : node.textContent) === text, { node: await editor.elementHandle(), text: original });
    check(`${label}: composition undo retains the original instance`, await editor.evaluate(node => node === window.nativeCompositionWitness));
  } finally { await cdp.detach(); }
}

export async function nativeSelectionAndCopy(page, editor, check, label) {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await editor.focus(); await page.keyboard.press('Control+Home');
  await page.keyboard.press('Shift+ArrowRight'); await page.keyboard.press('Shift+ArrowRight');
  const selected = await editor.evaluate(node => node instanceof HTMLTextAreaElement || node instanceof HTMLInputElement ? node.value.slice(node.selectionStart, node.selectionEnd) : getSelection().toString());
  check(`${label}: real keyboard selection`, selected.length === 2);
  // ProseMirror reconciles browser selection on its scheduled observer turn.
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  // Reject a stale clipboard left by a prior run, including one with the same
  // selected text. Only this real Ctrl+C may replace this unique sentinel.
  await page.evaluate(() => navigator.clipboard.writeText('MosaicMind pending copy ' + crypto.randomUUID()));
  await page.keyboard.press('Control+c');
  // Chromium hands the system clipboard write off asynchronously. Observe its
  // actual result within the existing timeout before comparing exact contents.
  await page.waitForFunction(async text => await navigator.clipboard.readText() === text, selected);
  check(`${label}: clipboard contains exact selected source`, await page.evaluate(() => navigator.clipboard.readText()) === selected);
}
