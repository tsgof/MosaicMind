import assert from 'node:assert/strict';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';

export const writingFixture = `# 周报

格式目标

待链接文本

x^2^

## 第一表

| 模块 | 缺陷数 |
| --- | --- |
| 编辑器 | 7 |
| 导图 | 3 |

## 第二表

| 地区 | 数量 |
| --- | --- |
| 甲 | 15 |
| 乙 | 20 |

${'用于检查阅读前后的滚动。\n\n'.repeat(85)}`;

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
  await button('列表').focus();
  await page.keyboard.press('Tab');
  check('keyboard focus reveals the Bold label without a pointer',
    await button('加粗').evaluate(node => node === document.activeElement && getComputedStyle(node.nextElementSibling).display !== 'none'));
  await select('格式目标');
  await button('标题').press('Enter');
  await button('标题').press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await waitSource('## 格式目标');
  check('keyboard heading changes only target line once', await source() === writingFixture.replace('格式目标', '## 格式目标'));
  await button('撤销编辑').click();
  check('heading undo restores source', await source() === writingFixture);

  await select('待链接文本', true);
  const before = await selection();
  await page.keyboard.press('Control+Shift+p');
  const palette = page.getByRole('combobox', { name: '搜索命令' });
  await palette.fill('插入或修改链接');
  await palette.press('Enter');
  check('command palette opens the same link workflow', await page.getByRole('textbox', { name: '链接地址' }).isVisible());
  await page.getByRole('textbox', { name: '链接地址' }).fill('https://example.test/new');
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
  await button('文中图示…').click();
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
