import assert from 'node:assert/strict';
import { runCherryUpstream } from './cherry-upstream-browser.mjs';

import { fixture } from './cherry-code-language-fixture.mjs';

const { out, observations } = await runCherryUpstream({
  feature: 'code-language',
  fixture,
  init: { engine: { syntax: { codeBlock: { changeLang: true, editCode: false, expandCode: true } } } },
  async exercise({ page, address, observations, screenshot }) {
    const selector = page.locator('select.cherry-code-preview-lang-select:visible');
    const block = (body) => page.locator('.cherry-previewer [data-type="codeBlock"] pre').filter({ hasText: body });
    const read = async (name) => {
      const observation = await page.evaluate(() => {
        const select = document.querySelector('select.cherry-code-preview-lang-select');
        return {
          source: window.cherry.editor.editor.view.state.doc.toString(),
          languages: [...document.querySelectorAll('.cherry-previewer [data-type="codeBlock"]')].map(
            (el) => el.dataset.lang,
          ),
          select: select
            ? {
                tag: select.tagName,
                value: select.value,
                visible: !!select.getClientRects().length,
                rectangle: select.getBoundingClientRect().toJSON(),
                options: [...select.options].map((o) => ({ value: o.value, disabled: o.disabled, hidden: o.hidden })),
              }
            : null,
        };
      });
      observations.push({ name, ...observation });
      await screenshot(name);
      return observation;
    };
    const load = async (options = '') => {
      await page.goto(address + options);
      await block('const marker').nth(1).waitFor();
    };
    const hover = async (node) => {
      await node.hover({ position: { x: 24, y: 12 } });
    };
    await page.setViewportSize({ width: 1200, height: 760 });
    await load();
    assert.equal((await read('01-before-hover')).select, null);
    await hover(block('const marker').nth(1));
    await selector.waitFor();
    const active = await read('02-select-second-duplicate');
    assert.equal(active.select.value, 'javascript');
    assert.ok(active.select.options.length > 100 && active.select.options.some((option) => option.value === 'mermaid'));
    await selector.selectOption('typescript');
    const second = fixture.lastIndexOf('```javascript\nconst marker');
    const after = fixture.slice(0, second) + fixture.slice(second).replace('```javascript', '```typescript');
    assert.equal((await read('03-change-second-duplicate')).source, after);
    await page.locator('.cm-content').focus();
    await page.keyboard.press('Control+z');
    assert.equal((await read('04-one-undo')).source, fixture);
    await load();
    await hover(block('unlabelled'));
    assert.equal((await read('05-unlabelled-option')).select?.value, '');
    await selector.selectOption('python');
    assert.equal((await read('06-unlabelled-set')).source, fixture.replace('```\nunlabelled\n```', '```python\n```'));
    await load();
    await hover(block('unknown'));
    assert.equal((await read('07-unregistered-option')).select?.value, '');
    assert.equal(await block('tilde').count(), 0);
    await hover(block('console.log'));
    assert.equal((await read('08-info-string-before')).select?.value, '');
    await selector.selectOption('python');
    assert.equal((await read('09-info-string-after')).source, fixture.replace('```javascript title=demo', '```python'));
    await page.setViewportSize({ width: 760, height: 560 });
    await load('?theme=dark');
    await hover(block('const marker').first());
    assert.equal((await read('10-narrow-dark')).select?.visible, true);
    await page.keyboard.press('Escape');
    assert.equal((await read('11-escape-no-write')).source, fixture);
    await load('?mode=previewOnly');
    await hover(block('const marker').first());
    assert.equal((await read('12-reading-no-selector')).select, null);
  },
});
console.log(`${observations.length} upstream code-language observations; evidence: ${out}`);
