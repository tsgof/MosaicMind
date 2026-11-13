import path from 'node:path';

export async function verifyVectorTopics(page, out, check) {
  const topic = page.locator('.map-topic-root');
  await topic.click();
  const shape = page.getByRole('combobox', { name: '节点形状', exact: true });
  await page.locator('.map-color-field input[type="color"]').nth(1).fill('#305d79');
  await page.locator('.map-color-field input[type="color"]').nth(2).fill('#c69e51');
  for (const value of ['rectangle', 'rounded', 'ellipse', 'pill', 'diamond']) {
    await shape.selectOption(value);
    await page.waitForFunction(value => document.querySelector('.map-topic-root')?.dataset.shape === value, value);
    const state = await topic.evaluate(node => {
      const native = getComputedStyle(node), visual = node.querySelector('.map-topic-shape');
      const css = getComputedStyle(visual), rect = visual.getBoundingClientRect(), box = node.getBoundingClientRect();
      return { tag: visual.tagName, fill: css.fill, stroke: css.stroke, radius: css.rx,
        nativeFill: native.backgroundColor, nativeBorder: native.borderTopColor, nativeBorderWidth: native.borderTopWidth, nativeShadow: native.boxShadow,
        width: rect.width, height: rect.height, hostWidth: box.width, hostHeight: box.height };
    });
    check(value + ' topic paints SVG geometry with actual fill/stroke and transparent native surface',
      state.tag === (value === 'ellipse' ? 'ellipse' : value === 'diamond' ? 'polygon' : 'rect') &&
      state.fill === 'rgb(48, 93, 121)' && state.stroke === 'rgb(198, 158, 81)' &&
      state.nativeFill === 'rgba(0, 0, 0, 0)' && (state.nativeBorder === 'rgba(0, 0, 0, 0)' || state.nativeBorderWidth === '0px') && state.nativeShadow === 'none' &&
      Math.abs(state.width - state.hostWidth) < 12 && Math.abs(state.height - state.hostHeight) < 12);
    if (value === 'rounded') {
      if (process.argv.includes('--topic-negative-control')) await topic.locator('.map-topic-surface').evaluate(node => { node.style.visibility = 'hidden'; });
      const before = await topic.screenshot();
      await topic.locator('.map-topic-surface').evaluate(node => { node.style.visibility = 'hidden'; });
      check('topic SVG surface changes pixels without CSS fallback', !before.equals(await topic.screenshot()));
      await topic.locator('.map-topic-surface').evaluate(node => { node.style.visibility = ''; });
    }
    await page.screenshot({ path: path.join(out, 'topic-' + value + '.png') });
  }
  check('topic selection is painted by SVG and preserves real selection', await topic.evaluate(node => {
    const css = getComputedStyle(node.querySelector('.map-topic-state-ring'));
    return node.classList.contains('is-selected') && css.stroke !== 'rgba(0, 0, 0, 0)' && parseFloat(css.strokeWidth) >= 2 && getComputedStyle(node).outlineStyle === 'none';
  }));
  await topic.hover();
  check('topic hover paints the SVG ring', await topic.locator('.map-topic-hover-ring').evaluate(node => getComputedStyle(node).stroke !== 'rgba(0, 0, 0, 0)'));
  await shape.selectOption('rounded');
  await page.getByRole('button', { name: '图内搜索 (Ctrl+F)', exact: true }).click();
  await page.getByRole('combobox', { name: '图内搜索主题文字', exact: true }).fill('SVG主题编辑');
  await page.waitForFunction(() => window.vectorAcceptance.mindmaps.search.store.getState().phase === 'ready');
  await page.getByRole('combobox', { name: '图内搜索主题文字', exact: true }).press('Enter');
  await page.waitForFunction(() => document.querySelector('.map-topic-root.is-search-active'));
  check('real map search paints the active SVG ring', await topic.locator('.map-topic-state-ring').evaluate(node => parseFloat(getComputedStyle(node).strokeWidth) === 3));
  await page.screenshot({ path: path.join(out, 'topic-search-active.png') });
  await page.getByRole('button', { name: '关闭图内搜索', exact: true }).click();
  await page.emulateMedia({ forcedColors: 'active' });
  check('topic SVG stays visible in forced colors', await topic.locator('.map-topic-shape').evaluate(node => {
    const css = getComputedStyle(node), host = getComputedStyle(node.closest('.map-topic'));
    return css.fill !== css.stroke && css.stroke !== 'rgba(0, 0, 0, 0)' && host.borderTopColor === 'rgba(0, 0, 0, 0)' && host.backgroundColor === 'rgba(0, 0, 0, 0)';
  }));
  check('forced colors keep multiline input glyphs exclusively in SVG', await page.getByRole('textbox', { name: '纯文本备注', exact: true }).evaluate(node => {
    const paint = node.parentElement.querySelector('.vector-field-paint text');
    return getComputedStyle(node).webkitTextFillColor === 'rgba(0, 0, 0, 0)' && getComputedStyle(paint).fill !== 'rgba(0, 0, 0, 0)';
  }));
  await page.screenshot({ path: path.join(out, 'topic-forced-colors.png') });
  await page.emulateMedia({ forcedColors: 'none' });
}
