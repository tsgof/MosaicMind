export const branchFixture = '# 城市散步手记\n\n开篇段落。\n\n## 沿河路线\n\n河岸正文。\n\n### 南桥出发\n\n桥头正文。\n\n### 河岸停留点\n\n河岸段落。\n\n##### 旧码头\n\n码头正文。\n\n### 回程建议\n\n回程正文。\n\n## 老城路线\n\n老城正文。';

export async function checkNavigationBranches(page, check, shot) {
  await page.setViewportSize({ width: 1200, height: 720 });
  const nav = page.getByRole('navigation', { name: '文档左侧快速导航', exact: true });
  const ticks = nav.locator('.quick-navigation-items > button');
  const card = page.getByRole('dialog', { name: '章节分支' });
  const chapter = ticks.filter({ hasText: '沿河路线' });
  const direct = card.getByRole('list', { name: '下一级标题' });
  await chapter.waitFor();
  await page.waitForFunction(() => [...document.querySelectorAll('.quick-navigation-items > button')].some(button => !button.disabled));
  check('default rail shows seven headings only', await nav.getAttribute('data-branch-rail') === 'true' && await ticks.count() === 7 && await nav.locator('[data-kind=paragraph]').count() === 0);
  const tools = nav.locator('.quick-navigation-tools').getByRole('button');
  const expectedTools = '展开文档目录|查看书签';
  check('wide rail has only directory and bookmarks', (await tools.evaluateAll(nodes => nodes.map(node => node.ariaLabel))).join('|') === expectedTools);
  const left = async tick => (await tick.locator('i').boundingBox()).x;
  check('ancestor levels have distinct fixed left anchors', await left(ticks.nth(0)) < await left(chapter) && await left(chapter) < await left(ticks.nth(2)) && await left(ticks.nth(3)) < await left(ticks.nth(4)));
  const gap = async (first, second) => {
    const a = await first.boundingBox(), b = await second.boundingBox();
    return b.y - (a.y + a.height);
  };
  check('real gaps separate chapters more than siblings', await gap(ticks.nth(5), ticks.nth(6)) >= 8 && await gap(chapter, ticks.nth(2)) < 2);
  const connector = tick => tick.evaluate(el => getComputedStyle(el, '::after').content);
  const color = tick => tick.locator('i').evaluate(el => getComputedStyle(el).backgroundColor);
  const childTick = ticks.nth(2), childColor = await color(childTick);
  check('no permanent branch connector in an idle group', await connector(childTick) === 'none');
  const snapshot = () => page.evaluate(() => {
    const view = window.editorAcceptance.view();
    return { selection: view.state.selection.toJSON(), top: view.scrollDOM.scrollTop, width: view.scrollDOM.clientWidth, source: view.state.doc.toString() };
  });
  const before = await snapshot();
  const active = await ticks.locator('xpath=self::*[@aria-current="location"]').getAttribute('data-quick-id');
  const anchor = await left(chapter), normalWidth = (await chapter.locator('i').boundingBox()).width;
  await shot('branch-rest');
  await chapter.hover();
  await direct.waitFor();
  check('hover lists only direct children in document order', (await direct.getByRole('button').allTextContents()).join('|') === '南桥出发|河岸停留点|回程建议');
  check('hover highlights the same rail children, without touching the editor', (await ticks.and(nav.locator('[data-branch-child]')).allTextContents()).join('|') === '南桥出发|河岸停留点|回程建议' && JSON.stringify(await snapshot()) === JSON.stringify(before));
  await page.waitForFunction(() => {
    const line = document.querySelector('.quick-navigation-items [data-preview="true"] i');
    return line && line.getBoundingClientRect().width > line.offsetWidth + 3;
  });
  check('hover stretches from its fixed edge and leaves current location and child color intact', Math.abs(await left(chapter) - anchor) < .5 &&
    (await chapter.locator('i').boundingBox()).width > normalWidth && await color(childTick) === childColor &&
    await ticks.locator('xpath=self::*[@aria-current="location"]').getAttribute('data-quick-id') === active);
  check('connectors belong only to direct children', await connector(childTick) !== 'none' && await connector(ticks.nth(4)) === 'none');
  const bookmark = card.getByRole('button', { name: '书签', exact: true });
  check('compact menu uses the title itself and has no routine status or duplicate locate action',
    await card.getByRole('button', { name: '沿河路线', exact: true }).isVisible() && await bookmark.getAttribute('aria-pressed') === 'false' &&
    await card.getByRole('button', { name: '定位此处' }).count() === 0 && !/未加书签|已保存正文/.test(await card.innerText()));
  check('short menu has no scrollbar', await card.evaluate(el => el.scrollHeight === el.clientHeight));
  await shot('branch-hover');
  await bookmark.click();
  await card.getByRole('button', { name: '编辑书签名称' }).click();
  await card.getByRole('textbox', { name: '书签名称' }).fill('码头路线书签');
  await card.getByRole('button', { name: '保存名称' }).click();
  await card.getByRole('button', { name: '保存名称' }).waitFor();
  await page.waitForFunction(() => [...document.querySelectorAll('.quick-navigation-card button')].some(button => button.textContent === '保存名称' && button.disabled));
  await nav.getByRole('button', { name: '查看书签' }).click();
  await nav.getByRole('button', { name: '定位书签：码头路线书签' }).waitFor();
  check('branch icon can add and rename a real bookmark', await nav.getByRole('button', { name: '定位书签：码头路线书签' }).isEnabled());
  await nav.getByRole('button', { name: '收起书签' }).click();
  await chapter.hover();
  await bookmark.click();
  await card.locator('button[aria-label="书签"][aria-pressed="false"]').waitFor();
  check('same icon removes the bookmark', await card.getByRole('button', { name: '编辑书签名称' }).count() === 0);
  await card.getByRole('button', { name: '沿河路线', exact: true }).click();
  await card.waitFor({ state: 'hidden' });
  await page.waitForFunction(() => {
    const view = window.editorAcceptance.view();
    return view.state.doc.lineAt(view.state.selection.main.head).text === '## 沿河路线';
  });
  check('clickable menu title jumps to the chapter without changing text', (await snapshot()).source === before.source);
  await chapter.hover();
  await direct.getByRole('button', { name: '河岸停留点' }).hover();
  await page.waitForTimeout(240);
  check('pointer can reach popup without dismissing it', await card.isVisible());
  await direct.getByRole('button', { name: '河岸停留点' }).click();
  await card.waitFor({ state: 'hidden' });
  await page.waitForFunction(() => {
    const view = window.editorAcceptance.view();
    return view.state.doc.lineAt(view.state.selection.main.head).text === '### 河岸停留点';
  });
  check('child uses the existing editor jump and preserves source', (await snapshot()).source === before.source);
  await ticks.filter({ hasText: '河岸停留点' }).hover();
  check('skipped Markdown heading level follows nearest real ancestor', (await direct.getByRole('button').allTextContents()).join('|') === '旧码头');
  await chapter.focus();
  await page.keyboard.press('ArrowRight');
  check('right arrow moves to first direct child', await direct.getByRole('button', { name: '南桥出发' }).evaluate(el => el === document.activeElement));
  await page.keyboard.press('Escape');
  check('Escape closes and returns focus', !await card.isVisible() && await chapter.evaluate(el => el === document.activeElement));
  await nav.getByRole('button', { name: '展开文档目录' }).click();
  await nav.getByRole('button', { name: '段落列表', exact: true }).click();
  check('expanded navigation retains paragraphs', await nav.locator('[data-kind=paragraph]').count() === 7);
  await nav.getByRole('button', { name: '收起段落列表' }).click();
  check('paragraph list closes back to the directory entry', await nav.getByRole('button', { name: '展开文档目录' }).evaluate(el => el === document.activeElement));
  await openPageEditorOptions(page);
  const select = page.getByRole('combobox', { name: '快速导航样式' });
  await select.selectOption('classic');
  check('real appearance selector switches to classic headings and paragraphs', await nav.getAttribute('data-branch-rail') === 'false' && await nav.locator('[data-kind=paragraph]').count() === 7);
  await select.selectOption('branch');
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 740, height: 630 });
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
  await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
  check('narrow rail has the same two direct entries', (await tools.evaluateAll(nodes => nodes.filter(node => node.getClientRects().length).map(node => node.ariaLabel))).join('|') === expectedTools);
  await chapter.hover();
  await card.waitFor();
  check('branch remains available without a second panel on narrow screens', await card.evaluate(el => el.getBoundingClientRect().right <= innerWidth));
  await shot('branch-narrow-dark');
  await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' });
  const media = await nav.locator('button[data-branch-child] i').first().evaluate(el => {
    const style = getComputedStyle(el);
    return [matchMedia('(forced-colors: active)').matches, matchMedia('(prefers-reduced-motion: reduce)').matches, style.forcedColorAdjust, style.transitionProperty, style.height];
  });
  check(`forced colors keeps child marks and reduced motion disables the stretch transition (${media.join(', ')})`, media.join('|') === 'true|true|none|none|2px');
}
import { openPageEditorOptions } from './page-appearance-controls.mjs';

