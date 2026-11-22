import assert from 'node:assert/strict';
import { foldFixture as fixture } from './cherry-source-fold-fixture.mjs';
import { runCherryUpstream } from './cherry-upstream-browser.mjs';

const { out, observations } = await runCherryUpstream({
  feature: 'source-fold',
  fixture,
  init: { editor: { codemirror: { lineNumbers: true } } },
  async exercise({ page, address, observations, screenshot }) {
    const gutter = page.locator('.cm-foldGutter');
    const icons = gutter.locator('.cm-gutterElement:not([style*="visibility"]) > [title]');
    const placeholders = page.locator('.cm-foldPlaceholder');
    const state = () =>
      page.evaluate(() => {
        const view = window.cherry.editor.editor.view;
        return { source: view.state.doc.toString(), selection: view.state.selection.toJSON() };
      });
    for (const [mode, theme] of [
      ['editOnly', 'light'],
      ['edit&preview', 'dark'],
    ]) {
      await page.setViewportSize({ width: 1200, height: 900 });
      await page.goto(`${address}?mode=${encodeURIComponent(mode)}&theme=${theme}`);
      await gutter.waitFor();
      const markers = await icons.evaluateAll((nodes) =>
        nodes.map((node) => {
          const view = window.cherry.editor.editor.view;
          const { top, height } = node.getBoundingClientRect();
          const pos = view.posAtCoords(
            { x: view.contentDOM.getBoundingClientRect().left + 12, y: top + height / 2 },
            false,
          );
          return { marker: node.textContent, title: node.title, line: view.state.doc.lineAt(pos).number };
        }),
      );
      assert.deepEqual(
        markers.map((m) => m.line),
        [1, 5, 9, 13, 15, 19, 22, 26],
      );
      assert.ok(markers.every((marker) => marker.marker === '⌄' && marker.title === 'Fold line'));
      assert.ok(
        await gutter.evaluate(
          (node) =>
            node.getBoundingClientRect().right <=
            node.parentElement.querySelector('.cm-lineNumbers').getBoundingClientRect().left + 1,
        ),
      );
      const before = await state();
      assert.equal(before.source, fixture);
      await screenshot(`${mode}-01-expanded`);
      await icons.nth(1).click();
      await placeholders.waitFor();
      assert.equal(await placeholders.textContent(), '…');
      assert.equal(await icons.nth(1).textContent(), '›');
      assert.equal(await icons.nth(1).getAttribute('title'), 'Unfold line');
      assert.equal(await page.locator('.cm-content').getByText('HIDDEN SECTION needle', { exact: true }).count(), 0);
      assert.deepEqual(await state(), before);
      await screenshot(`${mode}-02-folded`);
      await placeholders.click();
      await placeholders.waitFor({ state: 'detached' });
      assert.deepEqual(await state(), before);
      for (const [index, hidden] of [
        [4, 'HIDDEN FENCE needle'],
        [5, '> Quote continuation'],
        [6, 'Continued item'],
        [7, '| abc | 123 |'],
      ]) {
        const line = page.locator('.cm-content .cm-line').filter({ hasText: hidden });
        await line.waitFor();
        await icons.nth(index).click();
        await placeholders.waitFor();
        await line.waitFor({ state: 'detached' });
        await icons.nth(index).click();
        await line.waitFor();
        await placeholders.waitFor({ state: 'detached' });
        assert.deepEqual(await state(), before);
      }
      observations.push({
        mode,
        theme,
        markers,
        before,
        results: [
          'gutter collapse',
          'ellipsis expand',
          'fence, quote, list item and table fold/unfold',
          'unchanged source and selection',
        ],
      });
    }
  },
});
console.log(JSON.stringify({ out, observations: observations.length }));
