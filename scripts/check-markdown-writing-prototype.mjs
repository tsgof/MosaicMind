import assert from 'node:assert/strict';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';

import { writingFixture } from './cherry-writing-fixture.mjs';
export { writingFixture } from './cherry-writing-fixture.mjs';

export async function checkMarkdownWritingPrototype(page, check, screenshot) {
  const button = name => page.getByRole('button', { name, exact: true });
  const source = () => page.evaluate(() => window.editorAcceptance.store.getState().draft.content.source);
  const mode = name => selectMarkdownDisplay(page, name);
  const waitSource = text => page.waitForFunction(text => window.editorAcceptance.store.getState().draft.content.source.includes(text), text);
  const select = (text, reverse = false) => page.evaluate(({ text, reverse }) => {
    const v = window.editorAcceptance.view(), from = v.state.doc.toString().indexOf(text);
    if (from < 0) throw new Error(text);
    const to = from + text.length;
    v.dispatch({ selection: { anchor: reverse ? to : from, head: reverse ? from : to }, scrollIntoView: true }); v.focus();
  }, { text, reverse });
  const selection = () => page.evaluate(() => window.editorAcceptance.view().state.selection.toJSON());
  await screenshot('writing-baseline');
  await page.evaluate(() => { window.referenceEditor = window.editorAcceptance.view(); window.editorAcceptance.renderEditor(false, true); });
  await button('标题').waitFor();
  await screenshot('writing-wide');
  const appearance = button('页面与阅读'), help = button('快捷键帮助');
  for (const trigger of [appearance, help]) {
    await trigger.press('Enter');
    check('toolbar trigger expands: ' + await trigger.getAttribute('aria-label'), await trigger.getAttribute('aria-expanded') === 'true');
    await page.keyboard.press('Escape');
    check('Escape closes the toolbar panel: ' + await trigger.getAttribute('aria-label'), await trigger.getAttribute('aria-expanded') === 'false');
  }
  await page.evaluate(() => document.documentElement.dataset.theme = 'light');
  await screenshot('writing-wide-light');
  await page.evaluate(() => delete document.documentElement.dataset.theme);
  await button('列表').focus();
  await page.keyboard.press('Tab');
  check('keyboard focus reveals the Bold label without a pointer',
    await button('加粗').evaluate(node => node === document.activeElement && getComputedStyle(node.nextElementSibling).display !== 'none'));
  await select('格式目标');
  await button('标题').press('Enter');
  const headings = page.getByRole('group', { name: '标题选项' });
  check('heading rows show six Markdown syntax previews',
    (await headings.locator('code').allTextContents()).join(' ') === '# ## ### #### ##### ######');
  await screenshot('writing-heading-menu');
  await button('标题').press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await waitSource('## 格式目标');
  check('keyboard heading changes only target line once', await source() === writingFixture.replace('格式目标', '## 格式目标'));
  await button('撤销编辑').click();
  check('heading undo restores source', await source() === writingFixture);

  for (const [name, sample, shot] of [['列表', '- [ ]', 'list'], ['插入', '正文布局', 'insert'], ['文字', '选区字号', 'text'], ['段落', '引用与缩进', 'paragraph']]) {
    await button(name).press('Enter');
    const menu = page.getByRole('group', { name: `${name}选项` });
    check(`${name} menu exposes its visual guide`, await menu.getByText(sample, { exact: true }).count() === 1);
    await screenshot(`writing-${shot}-menu`);
    await page.keyboard.press('Escape');
    check(`${name} menu returns focus to trigger`, await button(name).evaluate(node => node === document.activeElement));
  }

  await select('待链接文本');
  await button('文字').press('Enter');
  check('font size strip shows all six choices', await page.getByRole('region', { name: '选区字号' }).getByRole('button').count() === 6);
  await button('文字').press('ArrowDown');
  await page.keyboard.press('Enter');
  await waitSource('~~待链接文本~~');
  await button('撤销编辑').click();
  check('format grid applies and undoes the existing command', await source() === writingFixture);
  await button('段落').press('Enter');
  check('paragraph panel has quote and alignment but no size options', await button('引用').isVisible() && await button('左对齐').isVisible() && !await button('选区字号 12px').count());
  await button('引用').click();
  await waitSource('> 待链接文本');
  await button('撤销编辑').click();
  check('paragraph quote is reversible', await source() === writingFixture);
  await select('待链接文本', true);
  const before = await selection();
  await page.keyboard.press('Control+Shift+p');
  const palette = page.getByRole('combobox', { name: '搜索命令' });
  await palette.fill('插入或修改链接');
  await palette.press('Enter');
  check('command palette opens the same link workflow', await page.getByRole('textbox', { name: '链接地址' }).isVisible());
  await page.getByRole('textbox', { name: '链接地址' }).fill('https://example.test/new');
  check('link form has a single primary submit action and keeps the address focused',
    await page.locator('.writing-link-actions [type="submit"]').count() === 1 &&
    await page.getByRole('textbox', { name: '链接地址' }).evaluate(node => node === document.activeElement));
  await screenshot('writing-link');
  await page.keyboard.press('Escape');
  check('cancel keeps exact source and reverse selection', await source() === writingFixture && JSON.stringify(await selection()) === JSON.stringify(before));
  await button('链接').click();
  await page.getByRole('textbox', { name: '链接地址' }).fill('javascript:alert(1)');
  await button('插入链接').click();
  await page.getByRole('alert').filter({ hasText: 'HTTP/HTTPS' }).waitFor();
  check('invalid URL is blocked', await source() === writingFixture);
  await page.getByRole('textbox', { name: '链接地址' }).fill('https://example.test/new?a=1&b=2');
  await page.getByRole('textbox', { name: '链接地址' }).press('Enter');
  await waitSource('[待链接文本](<https://example.test/new?a=1&amp;b=2>)');
  check('confirm inserts no example URL', !(await source()).includes('example.com'));
  await button('链接').click();
  await button('修改此链接').waitFor();
  await button('取消').click();
  await button('撤销编辑').click();
  check('link insertion has one undo', await source() === writingFixture);

  await mode('源码');
  await select('待链接文本');
  await button('插入').click();
  await button('图片或附件…').click();
  const resource = page.getByRole('dialog', { name: '插入文档图片与附件' });
  await resource.waitFor();
  check('opening resource chooser does not change draft', await source() === writingFixture);
  await button('确认准备资源').click();
  await button('插入就绪项到当前光标').waitFor();
  check('preparing resource still does not change draft', await source() === writingFixture);
  await screenshot('writing-resource-confirm');
  await button('插入就绪项到当前光标').click();
  await waitSource('合成图.png');
  await resource.waitFor({ state: 'hidden' });
  await button('撤销编辑').click();
  check('confirmed original resource transaction has one undo', await source() === writingFixture);
  await mode('分栏');

  await button('图示').click();
  const diagramMenu = page.getByRole('group', { name: '图示选项' });
  check('wide diagram picker uses three cards in its first row', await diagramMenu.locator('.writing-diagram-grid').first().evaluate(grid => {
    const cards = Array.from(grid.querySelectorAll('button'), node => node.getBoundingClientRect());
    return cards.length === 3 && cards.every(card => card.top === cards[0].top) && cards[2].left > cards[1].left;
  }));
  await screenshot('writing-diagram-picker');
  const diagramSearch = page.getByRole('searchbox', { name: '搜索图型' });
  await diagramSearch.fill('没有这种图');
  check('unknown diagram query reports an empty result without hiding document actions',
    await page.getByText('没有匹配的图型').isVisible() && await button('文中图示…').isVisible());
  await diagramSearch.fill('流程图');
  check('diagram search shows a preview for the matching template only',
    await button('流程图').locator('svg').isVisible() && await button('甘特图').count() === 0);
  await diagramSearch.press('Enter');
  check('search Enter does not write a template', await source() === writingFixture);
  await diagramSearch.press('ArrowDown');
  check('keyboard moves from search to the first matching template', await button('流程图').evaluate(node => node === document.activeElement));
  await page.keyboard.press('Enter');
  await waitSource('flowchart');
  await button('撤销编辑').click();
  check('keyboard template insertion uses one editor undo', await source() === writingFixture);

  await button('表格').click();
  const tableMenu = page.getByRole('group', { name: '表格选项' });
  check('table menu keeps its three icon and text actions',
    (await tableMenu.getByRole('button').allTextContents()).join('|') === '新建表格|快速插表|文中表格…' &&
    await tableMenu.locator('button > svg').count() === 3);
  await screenshot('writing-table-menu');
  await button('文中表格…').click();
  await page.keyboard.press('Escape');
  check('Escape from document objects returns to the exact parent action', await button('文中表格…').evaluate(node => node === document.activeElement));
  await page.keyboard.press('Escape');
  check('second Escape dismisses the menu without a write', await button('表格').evaluate(node => node === document.activeElement) && await source() === writingFixture);

  const pickFirstTable = async () => {
    await button('表格').click();
    await button('文中表格…').click();
    await page.getByRole('button', { name: /模块 \/ 缺陷数/ }).click();
  };
  await page.getByRole('button', { name: '编辑表格', exact: true }).first().click();
  await button('右侧插入列').click();
  await screenshot('writing-table-staged');
  check('staged table change has not written source', await source() === writingFixture);
  await button('关闭表格编辑').click();
  await button('放弃并关闭').click();
  check('closing staged edit does not change either table', await source() === writingFixture);
  await pickFirstTable();
  await button('右侧插入列').click();
  await button('应用到正文').click();
  check('apply changes only chosen table', (await source()).split('## 第二表')[1] === writingFixture.split('## 第二表')[1] && await source() !== writingFixture);
  await button('关闭表格编辑').click();
  await button('撤销编辑').click();
  check('whole table patch has one undo', await source() === writingFixture);

  await button('图示').click();
  const examples = page.getByRole('group', { name: '插入示例图表模板', exact: true });
  check('example chart insertion is visibly separated from the real-data action',
    await examples.getByRole('button', { name: '柱状图模板' }).isVisible() && await examples.getByRole('button', { name: '从文中表格制图…' }).count() === 0);
  await screenshot('writing-chart-entries');
  await button('从文中表格制图…').click();
  check('choosing the real-data action does not write sample Markdown', await source() === writingFixture);
  await page.getByRole('button', { name: /模块 \/ 缺陷数/ }).click();
  await button('预览图表').click();
  await page.getByAltText('表格数据图表预览，原始数据见下方明细').waitFor();
  await screenshot('writing-chart');
  await page.evaluate(() => { const v = window.editorAcceptance.view(); v.dispatch({ changes: { from: v.state.doc.length, insert: '外部更改' } }); });
  assert.equal(await button('插入独立图表').isDisabled(), true, 'stale preview must disable insertion');
  check('stale preview never writes a diagram', !(await source()).includes('```mermaid'));
  await button('关闭表格编辑').click();
  await button('撤销编辑').click();
  await pickFirstTable();
  await button('由此表制图').click();
  await button('预览图表').click();
  await page.getByAltText('表格数据图表预览，原始数据见下方明细').waitFor();
  await button('插入独立图表').click();
  const chart = (await source()).match(/```mermaid[\s\S]*?```/)?.[0];
  check('chosen table supplies chart data, not the other table', !!chart && chart.includes('编辑器') && !chart.includes('地区'));
  await page.evaluate(() => { const v = window.editorAcceptance.view(), at = v.state.doc.toString().indexOf('编辑器 | 7') + '编辑器 | '.length; v.dispatch({ changes: { from: at, to: at + 1, insert: '9' } }); });
  check('chart remains unchanged when source table changes', !!chart && (await source()).includes(chart));
  await button('关闭表格编辑').click();

  await mode('源码');
  await button('图示').click();
  await button('已有图示…').press('Enter');
  await page.getByRole('button', { name: /查看源码.*xychart/ }).waitFor();
  await page.keyboard.press('Escape');
  check('existing diagrams card restores focus to its own entry', await button('已有图示…').evaluate(node => node === document.activeElement));
  await button('已有图示…').press('Enter');
  const beforeLocate = await source();
  await page.getByRole('button', { name: /查看源码.*xychart/ }).click();
  check('existing chart entry only locates its source', await source() === beforeLocate && await page.evaluate(() => {
    const v = window.editorAcceptance.view(); return v.state.doc.lineAt(v.state.selection.main.head).text === '```mermaid';
  }));
  await page.evaluate(() => {
    const v = window.editorAcceptance.view(); v.dispatch({ selection: { anchor: 21, head: 18 } }); v.scrollDOM.scrollTop = 650;
  });
  const writing = await selection();
  const scrolled = () => page.evaluate(() => window.editorAcceptance.view().scrollDOM.scrollTop);
  const originalScroll = await scrolled();
  await mode('阅读预览');
  await button('继续写作').waitFor();
  check('reading is marked and contains no writing toolbar', await page.getByText('只读', { exact: true }).isVisible() && await button('表格').count() === 0);
  await screenshot('writing-reading');
  await button('继续写作').click();
  await page.waitForFunction(top => Math.abs(window.editorAcceptance.view().scrollDOM.scrollTop - top) < 3, originalScroll);
  check('resume restores instance, scroll and reverse selection', originalScroll > 0 && await page.evaluate(() => window.referenceEditor === window.editorAcceptance.view()) && JSON.stringify(await selection()) === JSON.stringify(writing));

  await mode('分栏');
  await page.evaluate(async () => {
    await window.editorAcceptance.settings.getState().change({ sync: false });
    window.editorAcceptance.view().scrollDOM.scrollTop = 415;
    document.querySelector('.markdown-preview-pane').scrollTop = 780;
    // Wait for the scroll events and CodeMirror measurements before acting on the visible position.
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
  check('split scroll positions are established before entering reading', await page.evaluate(() =>
    Math.abs(window.editorAcceptance.view().scrollDOM.scrollTop - 415) < 3 && Math.abs(document.querySelector('.markdown-preview-pane').scrollTop - 780) < 3));
  await mode('阅读预览');
  await page.locator('.markdown-preview-pane').evaluate(node => node.scrollTop = 105);
  await page.evaluate(async () => window.editorAcceptance.settings.getState().change({ sync: true }));
  await button('继续写作').click();
  await page.waitForFunction(() => Math.abs(window.editorAcceptance.view().scrollDOM.scrollTop - 415) < 3 && Math.abs(document.querySelector('.markdown-preview-pane').scrollTop - 780) < 3);
  check('resume split restores independent source and preview scroll positions', await button('分栏').getAttribute('aria-pressed') === 'true');
  await mode('源码');

  await page.evaluate(() => window.editorAcceptance.multiSelect());
  const afterReading = await source();
  await button('加粗').click();
  check('multi-selection is refused in writing toolbar', await source() === afterReading);
  await select('待链接文本');
  for (const inputMode of ['standard', 'compatible']) {
    await page.evaluate(async inputMode => window.editorAcceptance.settings.getState().change({ inputMode }), inputMode);
    const input = inputMode === 'compatible' ? page.locator('.markdown-native-input') : page.locator('.cm-content');
    await input.focus();
    await input.evaluate(node => node.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true })));
    check(`${inputMode} input reports composition`, await page.evaluate(() => window.editorAcceptance.store.getState().session.composing));
    await button('标题').click();
    check(`${inputMode} composition blocks writing menu without losing focus`, await input.evaluate(node => node === document.activeElement) && await source() === afterReading && await button('标题').getAttribute('aria-expanded') === 'false');
    await input.evaluate(node => node.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true })));
    await page.waitForFunction(() => !window.editorAcceptance.store.getState().session.composing);
    check(`${inputMode} composition end does not replay action`, await button('标题').getAttribute('aria-expanded') === 'false');
  }

  await page.evaluate(() => { document.getElementById('root').style.width = '535px'; });
  await page.locator('[data-compact-writing="true"]').waitFor();
  check('narrow header responds to editor container rather than window width', await page.evaluate(() => innerWidth > 1000));
  await page.evaluate(() => { document.getElementById('root').style.width = ''; });
  await page.setViewportSize({ width: 535, height: 740 });
  await page.evaluate(() => document.documentElement.dataset.theme = 'light');
  await screenshot('writing-narrow-light');
  for (const name of ['表格', '图示', '插入']) {
    await button(name).press('Enter');
    check(`narrow ${name} stays discoverable`, await page.getByRole('group', { name: `${name}选项` }).isVisible());
    await screenshot(`writing-narrow-${name}`);
    await page.keyboard.press('Escape');
    check(`Escape restores ${name} focus`, await button(name).evaluate(node => node === document.activeElement));
  }
  await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' });
  await button('图示').press('Enter');
  await page.getByRole('searchbox', { name: '搜索图型' }).press('ArrowDown');
  check('forced-colors keeps keyboard focus visible on a diagram preview', await button('柱状图模板').evaluate(node => {
    const style = getComputedStyle(node);
    return node.matches(':focus-visible') && style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) >= 2;
  }));
  await screenshot('writing-forced-colors');
  await page.keyboard.press('Escape');
  await page.emulateMedia({ forcedColors: 'none', reducedMotion: 'no-preference' });
  await page.evaluate(() => window.editorAcceptance.renderEditor(true, true));
  await mode('阅读预览');
  check('permission read-only cannot resume writing', await button('继续写作').count() === 0 && await button('表格').count() === 0);
}
