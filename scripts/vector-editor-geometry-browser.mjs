import path from 'node:path';
import fs from 'node:fs';

/** Compare actual native layout and SVG glyph coordinates after cache reuse,
 * wrapping and real appearance handlers. No second editor or source state. */
export async function verifyVectorEditorGeometry(page, out, check) {
  const aligned = () => {
    const root = document.querySelector('.markdown-source .cm-content');
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let source;
    while (walker.nextNode())
      if (walker.currentNode.data.includes('SVG source')) {
        source = walker.currentNode;
        break;
      }
    if (!source) { window.vectorGeometryDiagnostic = { missing: 'native source' }; return false; }
    // A narrow desktop pane can wrap between these words after a font change.
    // Anchor the unique word, which stays in one glyph run on both layouts.
    const from = source.data.indexOf('source'),
      range = document.createRange();
    range.setStart(source, from);
    range.setEnd(source, from + 1);
    const native = range.getBoundingClientRect();
    const text = [...document.querySelectorAll('.markdown-source .vector-document-paint text')].find((text) =>
      text.textContent.includes('source'),
    );
    if (!text) { window.vectorGeometryDiagnostic = { missing: 'SVG source', native: native.toJSON(), scroll: root.parentElement.scrollTop }; return false; }
    const point = text
      .getStartPositionOfChar(text.textContent.indexOf('source'))
      .matrixTransform(text.getScreenCTM());
    const glyph = text.getExtentOfChar(text.textContent.indexOf('source'));
    const top = new DOMPoint(glyph.x, glyph.y).matrixTransform(text.getScreenCTM());
    window.vectorGeometryDiagnostic = { native: native.toJSON(), point: {x:point.x,y:point.y}, top: {x:top.x,y:top.y}, font:getComputedStyle(source.parentElement).font, svgFont: text.style.font, text: text.textContent };
    return Math.abs(point.x - native.left) < 1 && Math.abs(top.y - native.top) < 2;
  };
  const waitAligned = async () => {
    try { await page.waitForFunction(aligned); }
    catch (error) {
      fs.writeFileSync(path.join(out,'editor-geometry-failure.json'),JSON.stringify(await page.evaluate(() => window.vectorGeometryDiagnostic),null,2));
      await page.screenshot({path:path.join(out,'editor-geometry-failure.png')});
      throw error;
    }
  };
  await waitAligned();
  check('wrapped SVG source preserves native tab-stop and glyph coordinates', await page.evaluate(aligned));
  await page.getByRole('button', { name: '编辑外观', exact: true }).click();
  const font = page.getByRole('combobox', { name: '编辑字体', exact: true }),
    size = page.getByRole('combobox', { name: '编辑字号', exact: true });
  const original = { font: await font.inputValue(), size: await size.inputValue() };
  await font.selectOption('serif');
  await size.selectOption('28');
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.cm-content')).fontSize === '28px');
  await waitAligned();
  check('cached SVG source follows actual font and size settings without glyph drift', await page.evaluate(aligned));
  await page.screenshot({path:path.join(out,'editor-font-cache.png')});
  await font.selectOption(original.font);
  await size.selectOption(original.size);
  await page.getByRole('button', { name: '编辑外观', exact: true }).click();
  await waitAligned();
  check('restored appearance retains native and SVG glyph alignment', await page.evaluate(aligned));
}
