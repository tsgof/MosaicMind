import assert from 'node:assert/strict';
import { runCherryUpstream } from './cherry-upstream-browser.mjs';
import { writingAssistFixture as fixture } from './cherry-writing-assist-fixture.mjs';

const prefix = '# W04 synthetic fixture\n';
const inBlank = (value) => prefix + value + fixture.slice(prefix.length);
const titles = ['一级标题', '二级标题', '三级标题', '', '清单', '引用', '表格', '代码块'];

const { out, observations } = await runCherryUpstream({
  feature: 'writing-assist',
  fixture,
  async exercise({ page, address, observations, screenshot }) {
    const editor = page.locator('.cm-content');
    const float = page.locator('.cherry-floatmenu');
    const panel = page.locator('.cherry-suggester-panel');
    const selected = panel.locator('.cherry-suggester-panel__item--selected');
    const grid = page.locator('.cherry-insert-table-menu:visible');
    const reset = async (query = '') => {
      await page.goto(address + query);
      await page.waitForFunction(() => !!window.cherry?.editor?.editor?.view);
    };
    const place = async (number, kind = 'start') => {
      await editor.focus();
      await page.evaluate(({ number, kind }) => {
        const { view } = window.cherry.editor.editor;
        const { from, to } = view.state.doc.line(number);
        const { constructor: Selection } = view.state.selection;
        const selection = kind === 'multiple'
          ? Selection.create([Selection.cursor(from), Selection.cursor(view.state.doc.line(number + 1).from)])
          : { anchor: kind === 'end' ? to : from, head: kind === 'start' ? from : to };
        view.dispatch({ selection, scrollIntoView: true });
      }, { number, kind });
    };
    const observe = async (label, expected, image = false) => {
      const actual = await page.evaluate(() => {
        const { state } = window.cherry.editor.editor.view;
        const bar = document.querySelector('.cherry-floatmenu');
        const list = document.querySelector('.cherry-suggester-panel');
        const visible = (element) => !!element?.checkVisibility() && !!element.getClientRects().length;
        const buttons = [...(bar?.querySelectorAll('.cherry-toolbar-button') ?? [])];
        const items = [...(list?.querySelectorAll('.cherry-suggester-panel__item') ?? [])];
        return {
          source: state.doc.toString(),
          selections: state.selection.ranges.length,
          line: state.doc.lineAt(state.selection.main.head).number,
          float: visible(bar),
          controls: buttons.map((element) => element.title),
          icons: buttons.map((element) => element.querySelector('.ch-icon')?.className ?? null),
          suggestions: visible(list),
          count: items.length,
          labels: items.map((element) => element.textContent.trim()),
          selected: list?.querySelector('.cherry-suggester-panel__item--selected')?.textContent.trim() ?? null,
        };
      });
      observations.push({ label, ...actual });
      if (image) await screenshot(label);
      for (const [key, value] of Object.entries(expected)) assert.deepEqual(actual[key], value, `${label}: ${key}`);
    };

    await page.setViewportSize({ width: 1200, height: 700 });
    await reset();
    await place(2);
    await observe('01-empty-split', { float: true, controls: titles, source: fixture }, true);
    await place(4);
    await observe('02-spaces', { float: false, source: fixture });
    await place(3, 'range');
    await observe('03-selection', { float: false, source: fixture });
    await place(2, 'multiple');
    await observe('04-multiple-cursors', { selections: 2, float: false, source: fixture });
    await place(6);
    await observe('05-after-list', { float: true, source: fixture });
    await place(8);
    await observe('06-empty-in-fence', { float: true, source: fixture }, true);
    await place(2);
    await editor.press('Escape');
    await observe('07-escape-does-not-close-float', { float: true, source: fixture });

    const insertions = [
      ['一级标题', '# 一级标题'], ['二级标题', '## 二级标题'], ['三级标题', '### 三级标题'],
      ['清单', '- [x] Item 1\n    - [x] Item 1.1\n- [x] Item 2'], ['引用', '> 引用'],
      ['代码块', '\n``` \ncode...\n```\n'],
    ];
    for (const [title, expected] of insertions) {
      await reset();
      await place(2);
      await float.locator(`[title="${title}"]`).click();
      await observe(`float-${title}`, { source: inBlank(expected) }, true);
      await editor.press('Control+z');
      await observe(`undo-${title}`, { source: fixture });
    }
    await reset();
    await place(2);
    await float.locator('[title="表格"]').click();
    await grid.waitFor();
    await observe('float-table-picker', { source: fixture }, true);
    const cell = grid.locator('[data-row="1"][data-col="1"]');
    await cell.hover();
    await cell.click();
    await grid.waitFor({ state: 'hidden' });
    assert.match(await page.evaluate(() => window.cherry.editor.editor.view.state.doc.toString()),
      /\| Header \|\n\| ------ \|\n\| Sample \|/);
    await observe('float-table-insert', {}, true);
    await editor.press('Control+z');
    await observe('float-table-undo', { source: fixture });

    await reset();
    await place(2);
    for (const [ticks, count] of [[1, 2], [2, 2], [3, 132]]) {
      await editor.press('`');
      await panel.waitFor();
      await observe(`language-${ticks}-backticks`, { source: inBlank('`'.repeat(ticks)), count, selected: null }, ticks === 3);
    }
    await editor.pressSequentially('js');
    await observe('language-filter-js', {
      source: inBlank('```js'), labels: ['js', 'jsdoc', 'json', 'json5', 'jsonp', 'jsstacktrace', 'jsx'], selected: null,
    }, true);
    await editor.press('ArrowDown');
    await selected.waitFor();
    await observe('language-arrow-down', { selected: 'js', source: inBlank('```js') }, true);
    await editor.press('ArrowDown');
    await observe('language-second', { selected: 'jsdoc' });
    await editor.press('ArrowUp');
    await editor.press('Enter');
    await panel.waitFor({ state: 'hidden' });
    await observe('language-confirm', { source: inBlank('```js\n\n```\n'), line: 3, suggestions: false }, true);

    for (const [line, kind, label, source] of [
      [2, 'start', 'empty', inBlank('/')],
      [8, 'start', 'fence', fixture.replace('```text\n\n', '```text\n/\n')],
      [12, 'end', 'url', fixture.replace('.invalid\n', '.invalid/\n')],
    ]) {
      await reset();
      await place(line, kind);
      await editor.press('/');
      await panel.waitFor();
      await observe(`slash-${label}`, { suggestions: true, count: 9, source, selected: null }, true);
      await editor.press('Escape');
      await panel.waitFor({ state: 'hidden' });
      await observe(`slash-escape-${label}`, { suggestions: false, source });
    }
    await reset();
    await place(2);
    await editor.press('/');
    await editor.press('Enter');
    await panel.waitFor({ state: 'hidden' });
    await observe('slash-enter-without-selection', { suggestions: false, source: inBlank('/') });
    await reset();
    await place(2);
    await editor.press('/');
    await editor.press('Tab');
    await observe('slash-tab-indents', { source: inBlank('  /'), selected: null });
    await reset();
    await place(2);
    await page.keyboard.insertText('、');
    await panel.waitFor();
    await observe('ideographic-comma', { suggestions: true, count: 11, source: inBlank('、') }, true);

    await page.setViewportSize({ width: 640, height: 560 });
    await reset('?mode=editOnly&theme=dark');
    await place(2);
    await observe('narrow-dark-source', { float: true, controls: titles, source: fixture }, true);
    await reset('?mode=previewOnly');
    await float.waitFor({ state: 'hidden' });
    await observe('preview-only', { float: false, suggestions: false, source: fixture });
  },
});
console.log(`${observations.length} upstream writing-assist observations; evidence: ${out}`);
