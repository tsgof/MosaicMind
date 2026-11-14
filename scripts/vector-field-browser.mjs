import fs from 'node:fs';
import path from 'node:path';

export async function verifyVectorField(page, out, check) {
  const input = page.getByRole('textbox', { name: '笔记标题', exact: true });
  const field = input.locator('..');
  await page.waitForFunction(() => window.vectorAcceptance.store.getState().draft.title === 'SVG 验收文档');
  await field.locator('.vector-field-paint text').first().waitFor();
  await page.waitForFunction(() => document.querySelector('input[aria-label="笔记标题"]').parentElement.dataset.ready === 'true');
  check('editable title has SVG glyphs and transparent native text', await input.evaluate(node => getComputedStyle(node).webkitTextFillColor === 'rgba(0, 0, 0, 0)') && await field.locator('.vector-field-paint text').first().evaluate(node => node.getBBox().width > 20));
  if (process.argv.includes('--field-negative-control')) await field.locator('.vector-field-paint').evaluate(node => { node.style.visibility = 'hidden'; });
  const painted = await field.screenshot();
  await field.locator('.vector-field-paint').evaluate(node => { node.style.visibility = 'hidden'; });
  check('editable SVG title changes pixels without native glyph fallback', !painted.equals(await field.screenshot()));
  await field.locator('.vector-field-paint').evaluate(node => { node.style.visibility = ''; });
  await input.focus();
  await page.keyboard.press('Control+a');
  fs.writeFileSync(path.join(out, 'field-selection-debug.json'), JSON.stringify(await input.evaluate(node => ({ active: document.activeElement === node, start: node.selectionStart, end: node.selectionEnd, value: node.value, html: node.parentElement.outerHTML })), null, 2));
  await page.waitForFunction(() => document.querySelectorAll('input[aria-label="笔记标题"] ~ .vector-field-paint .vector-field-selection').length > 0);
  check('native selection is painted by SVG without moving selection', await input.evaluate(node => node.selectionStart === 0 && node.selectionEnd === node.value.length));
  await page.keyboard.insertText('SVG 标题编辑 🙂');
  await page.waitForFunction(() => window.vectorAcceptance.store.getState().draft.title === 'SVG 标题编辑 🙂');
  await page.keyboard.press('Control+z');
  await page.waitForFunction(() => window.vectorAcceptance.store.getState().draft.title === 'SVG 验收文档');
  check('native title undo restores the real draft', await input.inputValue() === 'SVG 验收文档');
  await page.keyboard.press('Control+a');
  const longTitle = 'SVG长标题与字形测量🙂'.repeat(12);
  await page.keyboard.insertText(longTitle);
  await page.waitForFunction(() => document.querySelector('input[aria-label="笔记标题"]').scrollLeft > 0);
  check('SVG title follows native horizontal scrolling', await field.locator('.vector-field-paint text').first().evaluate(node => Number(node.getAttribute('x')) < 0));
  await page.keyboard.press('Home');
  await page.waitForFunction(() => document.querySelector('input[aria-label="笔记标题"]').scrollLeft === 0);
  await input.fill('');
  const protocol = await page.context().newCDPSession(page);
  await protocol.send('Input.imeSetComposition', { text: 'zhong', selectionStart: 5, selectionEnd: 5 });
  await page.waitForFunction(() => document.querySelector('input[aria-label="笔记标题"]').value === 'zhong');
  await protocol.send('Input.imeSetComposition', { text: '中文', selectionStart: 2, selectionEnd: 2 });
  await page.evaluate(() => document.fonts.dispatchEvent(new Event('loadingdone')));
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  check('browser IME retains native text and SVG preedit through painting and font events', await input.inputValue() === '中文' && await field.getAttribute('data-composing') === 'true' && await input.evaluate(node => {
    const paint = node.parentElement.querySelector('.vector-field-paint');
    return getComputedStyle(node).webkitTextFillColor === 'rgba(0, 0, 0, 0)' && getComputedStyle(paint).visibility === 'visible' && paint.textContent.includes('中文') && !!paint.querySelector('.vector-field-composition');
  }));
  await page.screenshot({ path: path.join(out, '08-composing-title.png') });
  await protocol.send('Input.insertText', { text: '中文' });
  await page.waitForFunction(() => !document.querySelector('input[aria-label="笔记标题"]').parentElement.hasAttribute('data-composing'));
  await page.waitForFunction(() => window.vectorAcceptance.store.getState().draft.title === '中文');
  check('committing browser IME text resumes SVG and the original draft handler', await field.locator('.vector-field-paint text').first().textContent() === '中文');
  await protocol.detach();
  await input.fill('SVG 验收文档');
  await page.keyboard.press('Tab');
  await page.screenshot({ path: path.join(out, '08-vector-title.png') });
  fs.writeFileSync(path.join(out, 'field-dom.html'), await field.evaluate(node => node.outerHTML));
}

export async function verifyScaledVectorField(page, out, check) {
  const input = page.getByRole('textbox', { name: '笔记标题', exact: true });
  await input.scrollIntoViewIfNeeded();
  fs.writeFileSync(path.join(out, 'field-scale-debug.json'), JSON.stringify(await input.evaluate(node => {
    const paint = node.parentElement.querySelector('.vector-field-paint text');
    const glyph = paint?.getBBox();
    const parents = []; for (let parent = node.parentElement; parent; parent = parent.parentElement) { const css = getComputedStyle(parent); parents.push({ class: parent.className, width: css.width, minWidth: css.minWidth, columns: css.gridTemplateColumns, bounds: parent.getBoundingClientRect().toJSON() }); }
    return { width: node.clientWidth, height: node.clientHeight, bounds: node.getBoundingClientRect().toJSON(), parents, glyph: glyph && { x: glyph.x, y: glyph.y, width: glyph.width, height: glyph.height }, html: node.parentElement.outerHTML };
  }), null, 2));
  await page.waitForFunction(() => {
    const input = document.querySelector('input[aria-label="笔记标题"]');
    const text = input.parentElement.querySelector('.vector-field-paint text');
    return text && text.getBBox().y >= -1 && text.getBBox().y + text.getBBox().height <= input.clientHeight + 2;
  });
  check('editable SVG glyphs remain within native input at 150 percent zoom', await input.locator('..').evaluate(node => node.getBoundingClientRect().right <= innerWidth + 1));
  await page.screenshot({ path: path.join(out, '09-vector-field-150-percent.png') });
}
