import fs from 'node:fs';
import path from 'node:path';

export async function verifyNativeVectorEditor(page, out, check) {
  await page.evaluate(() => window.mountPersistentVectorEditors());
  const host = page.locator('#vector-editor-fixture');
  await host.locator('.note-list-item').filter({ hasText: 'SVG 100k' }).first().click();
  await host.locator('.cm-content').waitFor();
  await host.getByRole('button', { name: '编辑外观', exact: true }).click();
  await host.getByRole('combobox', { name: '正文输入方式', exact: true }).selectOption('compatible');
  await host.getByRole('button', { name: '编辑外观', exact: true }).click();
  await host.getByRole('button', { name: '源码', exact: true }).click();
  const input = host.locator('textarea.markdown-native-input');
  const paint = host.locator('.native-markdown-paint');
  await page.waitForFunction(() => document.querySelector('.native-markdown-paint')?.textContent.includes('SVG source'));
  await input.evaluate(node => { window.nativeVectorWitness = node; });
  check('compatible body retains original textarea and masks native glyphs', await input.evaluate(node =>
    getComputedStyle(node).webkitTextFillColor === 'rgba(0, 0, 0, 0)' && node.value.length === 100000));
  await input.focus(); await page.keyboard.press('Control+Home');
  const nativePoint = await paint.locator('text').first().evaluate(node => {
    const point = node.getStartPositionOfChar(1), box = node.getBoundingClientRect();
    const screen = new DOMPoint(point.x, point.y).matrixTransform(node.getScreenCTM());
    return { x: screen.x + .05, y: box.top + box.height / 2 };
  });
  await page.mouse.click(nativePoint.x, nativePoint.y);
  check('native textarea hit testing agrees with the SVG glyph position', await input.evaluate(node => node.selectionStart === 1 && node.selectionEnd === 1));
  await page.keyboard.press('Control+Home');
  await page.evaluate(() => {
    window.nativeVectorSamples = [];
    document.querySelector('.markdown-native-input').addEventListener('beforeinput', () => {
      const start = performance.now(); requestAnimationFrame(() => requestAnimationFrame(() => window.nativeVectorSamples.push(performance.now() - start)));
    });
  });
  for (let count = 1; count <= 12; count++) {
    await page.keyboard.insertText('x'); await page.waitForFunction(n => window.nativeVectorSamples.length >= n, count);
  }
  const samples = await page.evaluate(() => window.nativeVectorSamples);
  const p95 = [...samples].sort((a, b) => a - b)[Math.ceil(samples.length * .95) - 1];
  fs.writeFileSync(path.join(out, 'native-editor-performance.json'), JSON.stringify({ samples, p95 }));
  check('compatible 100k native input to second rAF p95 stays at most 50ms', p95 <= 50);
  await page.keyboard.press('Control+s');
  await page.waitForFunction(() => window.vectorPersistentEditors.store.getState().saveStatus === 'saved');
  check('compatible SVG saves exact original native input through Repository CAS', await page.evaluate(async () => {
    const s = window.vectorPersistentEditors, note = await s.repository.get(s.notes.small.id);
    return note.revision === 2 && note.content.source === 'x'.repeat(12) + s.source100k;
  }));
  await host.getByRole('button', { name: '即时编辑', exact: true }).click();
  await page.waitForFunction(() => document.querySelector('.cm-native-live .native-markdown-paint text'));
  await host.getByRole('button', { name: '撤销编辑', exact: true }).click();
  await page.waitForFunction(() => { const s = window.vectorPersistentEditors; return s.store.getState().draft.content.source === s.source100k; });
  check('compatible live mode and undo preserve same textarea and exact source', await input.evaluate(node => node === window.nativeVectorWitness));
  await host.getByRole('button', { name: '源码', exact: true }).click();
  await input.focus(); await page.keyboard.press('Control+End');
  await page.waitForFunction(() => document.querySelector('.native-markdown-paint')?.textContent.includes('SVG source 14'));
  await page.screenshot({ path: path.join(out, 'native-editor-scrolled.png') });
  await input.blur();
  if (process.argv.includes('--native-editor-negative-control')) await paint.evaluate(node => { node.style.visibility = 'hidden'; });
  const before = await input.locator('..').screenshot();
  await paint.evaluate(node => { node.style.visibility = 'hidden'; });
  check('compatible body SVG glyphs change pixels with no HTML fallback', !before.equals(await input.locator('..').screenshot()));
  await paint.evaluate(node => { node.style.visibility = ''; });
  await input.focus(); await page.keyboard.press('Control+Home'); await page.keyboard.press('Shift+ArrowRight');
  await page.waitForFunction(() => document.querySelector('.native-svg-selection'));
  check('compatible body selection and caret use SVG over original native selection', await input.evaluate(node => node.selectionEnd - node.selectionStart === 1));
  await page.keyboard.press('ArrowRight');
  await page.waitForFunction(() => document.querySelector('.native-svg-caret'));
  await page.screenshot({ path: path.join(out, 'native-editor-caret.png') });
  await page.keyboard.press('Control+End');
  const compositionBefore = await input.inputValue();
  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send('Input.imeSetComposition', { text: '组合测试', selectionStart: 4, selectionEnd: 4 });
    await page.waitForFunction(() => document.querySelector('.native-markdown-paint')?.textContent.includes('组合测试') && document.querySelector('.native-svg-composition'));
    check('compatible native composition paints SVG preedit and underline while source stays committed', await input.inputValue() === compositionBefore + '组合测试' &&
      await page.evaluate(() => { const s = window.vectorPersistentEditors; return s.store.getState().draft.content.source === s.source100k; }));
    await page.screenshot({ path: path.join(out, 'native-editor-composition.png') });
    await cdp.send('Input.insertText', { text: '组合测试' });
    await page.waitForFunction(() => window.vectorPersistentEditors.store.getState().draft.content.source.endsWith('组合测试'));
    await page.keyboard.press('Control+z');
    await page.waitForFunction(() => { const s = window.vectorPersistentEditors; return s.store.getState().draft.content.source === s.source100k; });
    check('compatible native composition commits and undoes in same original textarea', await input.evaluate(node => node === window.nativeVectorWitness));
  } finally { await cdp.detach(); }
  await host.locator('.note-list-item').filter({ hasText: 'SVG 1MiB' }).first().click();
  await host.getByRole('button', { name: '源码', exact: true }).click();
  await page.waitForFunction(() => document.querySelector('.native-markdown-paint')?.textContent.includes('SVG 1MiB'));
  check('1MiB compatible glyphs stay bounded without truncating the native document', await paint.locator('text').count() < 500 &&
    await input.evaluate(node => node.value === window.vectorPersistentEditors.source1m));
  await input.focus(); await page.keyboard.press('Control+End');
  await page.waitForFunction(() => document.querySelector('.markdown-native-input').scrollTop > 10000);
  await page.screenshot({ path: path.join(out, 'native-editor-1m.png') });
  await page.setViewportSize({ width: 850, height: 760 });
  await page.evaluate(() => { document.documentElement.style.zoom = '1.5'; });
  await page.waitForFunction(() => document.querySelector('.native-markdown-paint text'));
  await page.screenshot({ path: path.join(out, 'native-editor-narrow-150.png') });
  await page.evaluate(() => { document.documentElement.style.zoom = ''; });
  await page.setViewportSize({ width: 1440, height: 950 });
  await page.emulateMedia({ forcedColors: 'active' });
  try { await page.screenshot({ path: path.join(out, 'native-editor-contrast.png') }); }
  catch (error) {
    fs.writeFileSync(path.join(out, 'native-contrast-failure.json'), JSON.stringify(await page.evaluate(() => ({
      fonts: [...document.fonts].map(font => ({ family: font.family, status: font.status })),
      input: document.querySelector('.markdown-native-input')?.getBoundingClientRect().toJSON(),
      paint: document.querySelector('.native-markdown-paint')?.outerHTML,
    })))); throw error;
  }
  check('compatible high contrast glyphs remain real SVG text', await paint.locator('text').first().evaluate(node => getComputedStyle(node).fill !== 'rgba(0, 0, 0, 0)'));
  await page.emulateMedia({ forcedColors: 'none' });
  await page.evaluate(() => { document.documentElement.style.zoom = ''; });
  await page.setViewportSize({ width: 1440, height: 950 });
  await page.evaluate(async () => {
    const s = window.vectorPersistentEditors;
    s.singleSource = ('Single paragraph 中文 🧩\t native ligature ffi abcdefghijklmnopqrstuvwxyz ').repeat(18000).slice(0, 1048576);
    s.single = await s.repository.create({ title: 'SVG single paragraph', content: { format: 'markdown', schemaVersion: 1, source: s.singleSource, textFormat: { encoding: 'utf-8', bom: false, eol: 'lf' } } });
    await s.store.getState().refresh();
  });
  const start = Date.now();
  if (!await host.locator('.note-list-item').filter({ hasText: 'SVG single paragraph' }).first().isVisible()) {
    await host.getByRole('button', { name: '显示导航', exact: true }).click();
  }
  await host.locator('.note-list-item').filter({ hasText: 'SVG single paragraph' }).first().click();
  await host.getByRole('button', { name: '源码', exact: true }).click();
  await page.waitForFunction(() => document.querySelector('.native-markdown-paint')?.textContent.includes('Single paragraph'));
  const opening = Date.now() - start;
  check('1MiB compatible single paragraph opens within two seconds', opening <= 2000);
  await input.focus(); await page.keyboard.press('Control+End');
  await page.waitForFunction(() => document.querySelector('.markdown-native-input').scrollTop > 10000);
  await page.screenshot({ path: path.join(out, 'native-editor-single-paragraph.png') });
  check('1MiB single paragraph stays exact and SVG remains bounded at its end', await paint.locator('text').count() < 500 &&
    await input.evaluate(node => node.value === window.vectorPersistentEditors.singleSource));
  await input.evaluate(node => {
    window.singleSamples = [];
    node.addEventListener('beforeinput', () => { const start = performance.now(); requestAnimationFrame(() => requestAnimationFrame(() => window.singleSamples.push(performance.now() - start))); });
  });
  for (let count = 1; count <= 12; count++) { await page.keyboard.insertText('x'); await page.waitForFunction(n => window.singleSamples.length >= n, count); }
  const singleSamples = await page.evaluate(() => window.singleSamples);
  const singleP95 = [...singleSamples].sort((a, b) => a - b)[Math.ceil(singleSamples.length * .95) - 1];
  fs.writeFileSync(path.join(out, 'native-editor-single-performance.json'), JSON.stringify({ bytes: 1048576, opening, svgRuns: await paint.locator('text').count(), samples: singleSamples, p95: singleP95 }));
  check('1MiB single paragraph input keeps exact source and original native session', await input.inputValue() === await page.evaluate(() => window.vectorPersistentEditors.singleSource + 'x'.repeat(12)));
  await host.getByRole('button', { name: '即时编辑', exact: true }).click();
  await input.focus(); await page.keyboard.press('Control+End');
  await page.waitForFunction(() => document.querySelector('.cm-native-live .native-markdown-paint text'));
  check('1MiB live active paragraph keeps exact native window and bounded SVG', await input.inputValue() === await page.evaluate(() => window.vectorPersistentEditors.singleSource + 'x'.repeat(12)) && await paint.locator('text').count() < 500);
  const liveRange = await input.evaluate(node => ({ from: node.dataset.sourceFrom, to: node.dataset.sourceTo, paneHeight: node.parentElement.scrollHeight }));
  await input.evaluate(node => { node.parentElement.scrollTop -= 200; });
  await page.screenshot({ path: path.join(out, 'native-editor-single-live.png') });
  check('live native mirror does not extend the document scroll height while scrolling', await input.evaluate((node, original) => Math.abs(node.parentElement.scrollHeight - original) < 2, liveRange.paneHeight));
  await page.evaluate(() => window.unmountPersistentVectorEditors());
}
