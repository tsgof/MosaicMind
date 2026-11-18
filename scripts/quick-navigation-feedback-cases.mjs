import assert from 'node:assert/strict';

export async function checkNavigationFeedback(page, check, shot) {
  const rail = page.getByRole('navigation', { name: '文档左侧快速导航' });
  const items = rail.locator('[data-quick-id]');
  const card = page.getByRole('dialog', { name: '段落摘要' });
  const sample = item => item.locator('i').evaluate(line => {
    const style = getComputedStyle(line), row = line.parentElement.getBoundingClientRect();
    const rect = line.getBoundingClientRect();
    return { left: rect.left, right: rect.right, width: rect.width, height: row.height, opacity: Number(style.opacity), color: style.backgroundColor };
  });
  const before = await page.evaluate(() => {
    const c = window.editorAcceptance;
    return { source: c.store.getState().draft.content.source, head: c.view().state.selection.main.head, top: c.view().scrollDOM.scrollTop };
  });
  const metrics = await items.evaluateAll(nodes => nodes.map(node => ({
    width: node.querySelector('i').getBoundingClientRect().width, height: node.getBoundingClientRect().height,
  })));
  check('dense document keeps uniform marks and bounded compact spacing', metrics.every(m => m.width === 12 && m.height >= 10 && m.height <= 11));
  for (const theme of ['light', 'dark']) {
    await page.evaluate(theme => document.documentElement.dataset.theme = theme, theme);
    const bars = await page.evaluate(() => ['.cm-scroller', '.quick-navigation-items'].map(selector => {
      const node = document.querySelector(selector);
      return { expected: selector === '.cm-scroller' ? 7 : 2, gutter: node.offsetWidth - node.clientWidth, stable: getComputedStyle(node).scrollbarGutter === 'stable', overflows: node.scrollHeight > node.clientHeight, width: getComputedStyle(node, '::-webkit-scrollbar').width, arrows: getComputedStyle(node, '::-webkit-scrollbar-button').display };
    }));
    check(`${theme}: sidebar scrollbars stay 2px while body scrollbars remain 7px`, bars.every(bar => bar.gutter === (bar.overflows || bar.stable ? bar.expected : 0) && bar.width === `${bar.expected}px` && bar.arrows === 'none'));
    await page.mouse.move(1300, 30); await page.waitForTimeout(250);
    const first = items.nth(2), next = items.nth(3), idle = await sample(first);
    await first.hover(); await card.waitFor(); await page.waitForTimeout(160);
    const highlighted = await sample(first);
    check(`${theme}: hovering visibly strengthens the selected mark`, highlighted.opacity > idle.opacity && highlighted.color !== idle.color);
    check(`${theme}: hovered mark more than doubles its length without moving targets`, highlighted.width > idle.width * 2 && highlighted.width <= 28 && highlighted.height === idle.height);
    check(`${theme}: mark grows only to the right with its left endpoint fixed`, Math.abs(highlighted.left - idle.left) < .1 && highlighted.right > idle.right + 12);
    check(`${theme}: stretched marks fit inside the rail without horizontal overflow`, await items.evaluateAll(nodes => nodes.every(node => {
      const line = node.querySelector('i').getBoundingClientRect(), box = node.getBoundingClientRect();
      return line.left >= box.left && line.right <= box.right + .1 && node.parentElement.scrollWidth <= node.parentElement.clientWidth;
    })));
    const neighbors = await Promise.all([items.nth(3), items.nth(4), items.nth(5), items.nth(6)].map(sample));
    check(`${theme}: neighboring marks stretch progressively and change color`, highlighted.width > neighbors[0].width && neighbors[0].width > neighbors[1].width && neighbors[1].width > neighbors[2].width && neighbors[2].width > neighbors[3].width && neighbors[3].width === idle.width && neighbors[0].color !== idle.color);
    await shot(`feedback-${theme}-hover`);
    await next.hover(); await page.waitForTimeout(160);
    check(`${theme}: pointer movement updates summary and tapers the previous mark`, (await card.locator('p').textContent()) === (await next.locator('span').textContent()) && (await sample(first)).opacity < highlighted.opacity && (await sample(first)).width < highlighted.width && (await sample(first)).width > idle.width);
    await card.hover(); await page.waitForTimeout(260);
    check(`${theme}: mark remains highlighted and stretched while operating its card`, await next.getAttribute('aria-expanded') === 'true' && (await sample(next)).opacity === 1 && (await sample(next)).width === highlighted.width);
    await shot(`feedback-${theme}-card`);
    await page.mouse.move(1300, 30); await card.waitFor({ state: 'hidden' });
    await page.waitForFunction(opacity => Number(getComputedStyle(document.querySelectorAll('[data-quick-id] i')[3]).opacity) === opacity, idle.opacity);
    check(`${theme}: leaving rail and card clears feedback`, !await card.isVisible() && (await sample(next)).opacity === idle.opacity && (await sample(next)).width === idle.width);
  }
  check('hover feedback preserves source, caret and actual scroll', await page.evaluate(before => {
    const c = window.editorAcceptance;
    return c.store.getState().draft.content.source === before.source && c.view().state.selection.main.head === before.head && c.view().scrollDOM.scrollTop === before.top;
  }, before));
  const scroller = page.locator('.cm-scroller');
  const drag = await scroller.evaluate(node => {
    const box = node.getBoundingClientRect();
    return { x: box.right - 3.5, y: box.top + Math.max(10, node.clientHeight * node.clientHeight / node.scrollHeight / 2) };
  });
  await page.mouse.move(drag.x, drag.y); await page.mouse.down();
  await page.mouse.move(drag.x, drag.y + 160, { steps: 12 }); await page.mouse.up();
  await page.waitForFunction(() => window.editorAcceptance.view().scrollDOM.scrollTop > 100);
  check('dragging the slim native thumb really scrolls the document', await scroller.evaluate(node => node.scrollTop > 100));
  await shot('cherry-scrollbar-drag');
  await scroller.evaluate(node => node.scrollTo(0, 0));
  await page.keyboard.press('Tab');
  await items.nth(2).focus(); await card.waitFor();
  check('keyboard focus exposes the same summary and visible focus', await items.nth(2).evaluate(node => node.matches(':focus-visible') && getComputedStyle(node).outlineStyle !== 'none'));
  await page.keyboard.press('Escape');
  await card.waitFor({ state: 'hidden' });
  check('Escape clears preview feedback', !await card.isVisible() && await items.nth(2).getAttribute('aria-expanded') === 'false');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  assert.ok(await items.nth(2).locator('i').evaluate(node => getComputedStyle(node).transitionDuration.split(',').every(value => parseFloat(value) <= .00001)));
  check('reduced motion disables mark transitions', true);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.mouse.move(1300, 30);
}
