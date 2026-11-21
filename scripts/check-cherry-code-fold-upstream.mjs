import assert from 'node:assert/strict';
import { codeFoldFixture, longCode } from './cherry-code-fold-fixture.mjs';
import { withCherryTestBrowser } from './cherry-test-browser.mjs';
import { runCherryUpstream } from './cherry-upstream-browser.mjs';

const fold = !process.argv.includes('--disabled');
const { out, observations } = await runCherryUpstream({
  feature: 'code-fold', fixture: codeFoldFixture, withBrowser: withCherryTestBrowser,
  init: { engine: { syntax: { codeBlock: { expandCode: fold, editCode: false, changeLang: false } } } },
  async exercise({ page, address, observations, screenshot }) {
    for (const mode of ['edit&preview', 'previewOnly']) {
      await page.setViewportSize(mode === 'previewOnly' ? { width: 760, height: 560 } : { width: 1200, height: 760 });
      await page.goto(`${address}?mode=${encodeURIComponent(mode)}&theme=${mode === 'previewOnly' ? 'dark' : 'light'}`);
      const blocks = page.locator('.cherry-previewer [data-type="codeBlock"]');
      await blocks.nth(3).waitFor();
      const first = blocks.first();
      await first.scrollIntoViewIfNeeded();
      const sample = async (action, shot = true) => {
        const state = await blocks.evaluateAll(nodes => nodes.map(node => {
          const pre = node.querySelector('pre');
          return { collapsed: node.classList.contains('cherry-code-unExpand'), height: pre.clientHeight, cssHeight: getComputedStyle(pre).height,
            fullHeight: pre.scrollHeight, expansion: node.querySelector('.expand-btn')?.outerHTML,
            text: pre.innerText };
        }));
        const source = await page.evaluate(() => window.cherry.getMarkdown());
        assert.equal(source.trimEnd(), codeFoldFixture.trimEnd());
        assert.equal(state[0].text.trimEnd(), longCode);
        observations.push({ mode, action, state });
        if (shot) await screenshot(`${mode === 'previewOnly' ? 'reading' : 'split'}-${action}`);
        return state;
      };
      const initial = await sample('initial');
      assert.deepEqual(initial.map(block => block.collapsed), fold ? [true, false, true, true] : [false, false, false, false]);
      if (!fold) continue;
      assert.equal(initial[0].cssHeight, '240px');
      assert.ok(initial[0].fullHeight > initial[0].height);
      const expand = first.locator('.expand-btn');
      assert.equal(await expand.evaluate(node => node.tabIndex), -1);
      await expand.click();
      await first.locator('pre').hover({ position: { x: 40, y: 8 } });
      const collapse = page.locator('.cherry-unExpand-code-block:visible');
      await collapse.waitFor();
      assert.equal((await sample('expanded'))[0].collapsed, false);
      assert.equal(await collapse.evaluate(node => node.tabIndex), -1);
      await collapse.click();
      await expand.waitFor();
      assert.equal((await sample('refolded'))[0].collapsed, true);
    }
  },
});
console.log(`${observations.length} upstream code fold observations; evidence: ${out}`);
