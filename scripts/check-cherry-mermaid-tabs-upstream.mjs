import assert from 'node:assert/strict';
import { runCherryUpstream } from './cherry-upstream-browser.mjs';
import { withCherryTestBrowser } from './cherry-test-browser.mjs';
import { diagramSource, mermaidTabsFixture as fixture } from './cherry-mermaid-tabs-fixture.mjs';

const { out, observations } = await runCherryUpstream({
  feature: 'mermaid-tabs', fixture, withBrowser: withCherryTestBrowser,
  init: { engine: { syntax: { codeBlock: { mermaid: { showSourceToolbar: true } } } } },
  async exercise({ page, address, screenshot, observations }) {
    page.setDefaultTimeout(9000);
    const figures = page.locator('.cherry-previewer figure[data-type="mermaid"]');
    const tab = (node, mode) => node.locator(`.cherry-mermaid-source-toolbar-tab[data-mode="${mode}"]`);
    const panel = (node, mode) => node.locator(`.cherry-mermaid-source-toolbar-panel[data-mode="${mode}"]`);
    const source = () => page.evaluate(() => window.cherry.editor.editor.view.state.doc.toString());
    const load = async (params = '') => {
      await page.goto(address + params);
      await panel(figures.first(), 'preview').locator('svg').waitFor();
      assert.equal(await figures.count(), 2);
    };
    const observe = async (name, index = 0) => {
      const fig = figures.nth(index);
      const result = await fig.evaluate(node => {
        const bar = node.querySelector('.cherry-mermaid-source-toolbar-switch');
        return { active: node.querySelector('.cherry-mermaid-source-toolbar-tab.active')?.dataset.mode,
          tabs: [...bar.querySelectorAll('.cherry-mermaid-source-toolbar-tab')].map(tab => ({ label: tab.textContent, width: tab.offsetWidth, keyboard: tab.tabIndex >= 0 })),
          switchWidth: bar.offsetWidth, sliderLeft: getComputedStyle(bar.lastElementChild).left,
          source: node.querySelector('.cherry-mermaid-source-toolbar-panel[data-mode="source"]')?.textContent };
      });
      observations.push({ name, ...result });
      await screenshot(name);
      return result;
    };
    await page.setViewportSize({ width: 1200, height: 760 });
    await load();
    const initial = await observe('01-preview-default');
    assert.equal(initial.active, 'preview');
    assert.deepEqual(initial.tabs.map(tab => tab.label), ['预览', '源码']);
    assert.deepEqual(initial.tabs.map(tab => tab.width), [60, 60]);
    assert.equal(initial.switchWidth, 127);
    await tab(figures.nth(1), 'source').click();
    await panel(figures.nth(1), 'source').waitFor();
    const second = await observe('02-source-second-duplicate', 1);
    assert.equal(second.active, 'source');
    assert.ok(second.source.includes(diagramSource.split('\n')[0]));
    assert.equal(await panel(figures.first(), 'preview').isVisible(), true);
    assert.equal(await source(), fixture);
    await panel(figures.nth(1), 'source').locator('pre').hover();
    const copy = page.locator('.cherry-copy-code-block:visible');
    const copyVisible = await copy.count();
    if (copyVisible) {
      await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(address).origin });
      await copy.click();
      const copied = await page.evaluate(() => navigator.clipboard.readText());
      assert.equal(copied.replaceAll('\r\n', '\n').trimEnd(), diagramSource);
      observations.push({ name: '02b-source-copy', copied });
    } else observations.push({ name: '02b-no-source-copy' });
    await tab(figures.nth(1), 'preview').click();
    await panel(figures.nth(1), 'preview').locator('svg').waitFor();
    assert.equal((await observe('03-back-to-preview', 1)).active, 'preview');
    assert.equal(await source(), fixture);
    await page.setViewportSize({ width: 760, height: 560 });
    await load('?theme=dark&mode=previewOnly');
    await tab(figures.first(), 'source').click();
    assert.equal((await observe('04-dark-narrow-reading-source')).active, 'source');
  },
});
console.log(`${observations.length} upstream Mermaid tab observations; evidence: ${out}`);
