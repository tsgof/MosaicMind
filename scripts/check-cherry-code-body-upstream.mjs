import assert from 'node:assert/strict';
import { runCherryUpstream } from './cherry-upstream-browser.mjs';
import { fixture } from './cherry-code-body-fixture.mjs';

const marker = 'const marker = "保持";';

const { out, observations } = await runCherryUpstream({
  feature: 'code-body',
  fixture,
  init: { engine: { syntax: { codeBlock: { editCode: true, changeLang: true, copyCode: true, expandCode: true } } } },
  async exercise({ page, address, observations, screenshot }) {
    const blocks = page.locator('.cherry-previewer [data-type="codeBlock"]');
    const duplicate = blocks.filter({ hasText: marker });
    const edit = page.locator('.cherry-edit-code-block:visible');
    const overlay = page.locator('.cherry-previewer-codeBlock-content-handler__input');
    const input = overlay.locator('.cm-content');
    const source = () => page.evaluate(() => window.cherry.editor.editor.view.state.doc.toString());
    const hover = (target) => target.locator('pre').hover({ position: { x: 20, y: 12 } });
    const snapshot = async (name, target) => {
      const info = await overlay.evaluateAll((nodes) => nodes.map((node) => {
        const input = node.querySelector('.cm-content');
        return { box: node.getBoundingClientRect().toJSON(),
          focus: document.activeElement === input, text: input?.innerText,
          hasGutter: !!node.querySelector('.cm-lineNumbers'), hasWrapping: input?.classList.contains('cm-lineWrapping') };
      }));
      observations.push({ name, source: await source(), editButtons: await edit.count(), overlay: info,
        block: target ? await target.boundingBox() : undefined });
      await screenshot(name);
      return observations.at(-1);
    };
    const load = async (params = '') => {
      await page.goto(address + params);
      await duplicate.nth(1).waitFor();
    };
    const open = async (target) => {
      await hover(target);
      await edit.click();
      await input.waitFor();
    };

    await page.setViewportSize({ width: 1200, height: 760 });
    await load();
    await hover(duplicate.nth(1));
    await edit.waitFor();
    assert.equal(await edit.evaluate((node) => node.matches('button,[tabindex]')), false);
    assert.equal(await edit.locator('.ch-icon-edit').count(), 1);
    await snapshot('01-hover-edit-icon', duplicate.nth(1));
    await edit.click();
    await input.waitFor();
    const opened = await snapshot('02-open-second-duplicate', duplicate.nth(1));
    assert.equal(opened.source, fixture);
    assert.equal(opened.overlay[0].focus, true);
    assert.equal(opened.overlay[0].hasGutter, true);
    assert.equal(opened.overlay[0].hasWrapping, true);
    assert.match(opened.overlay[0].text, /const marker = "保持";/u);
    await input.press('Control+Home');
    await input.press('End');
    await input.press('Enter');
    await page.keyboard.insertText('// new line');
    const at = fixture.lastIndexOf(marker) + marker.length;
    const changed = fixture.slice(0, at) + '\n// new line' + fixture.slice(at);
    assert.equal((await snapshot('03-typing-already-wrote-source')).source, changed);
    await input.press('Escape');
    assert.equal((await snapshot('04-escape-does-not-revert')).source, changed);
    await page.locator('.cherry-previewer h1').click();
    await input.waitFor({ state: 'detached' });
    assert.equal((await snapshot('05-outside-closes-without-reverting')).source, changed);

    await load();
    await open(duplicate.nth(1));
    await input.press('Control+a');
    await page.keyboard.insertText('// replacement');
    const replaced = await snapshot('06-replace-all-includes-the-fence-separator');
    assert.ok(replaced.source.includes('// replacement```'));
    assert.ok(replaced.source.includes(marker));

    await load();
    const long = blocks.filter({ hasText: '// long line 1' });
    await long.waitFor();
    assert.equal(await long.evaluate((node) => node.classList.contains('cherry-code-unExpand')), true);
    await open(long);
    const expanded = await snapshot('07-edit-expands-long-block', long);
    assert.equal(await long.evaluate((node) => node.classList.contains('cherry-code-expand')), true);
    assert.match(expanded.overlay[0].text, /\/\/ long line 14/u);

    await page.setViewportSize({ width: 760, height: 560 });
    await load('?theme=dark');
    await open(duplicate.first());
    const dark = await snapshot('08-dark-narrow', duplicate.first());
    assert.equal(dark.overlay[0].focus, true);
    await load('?mode=previewOnly');
    await hover(duplicate.first());
    const reading = await snapshot('09-reading-has-no-edit-entry', duplicate.first());
    assert.equal(reading.editButtons, 0);
    assert.deepEqual(reading.overlay, []);
  },
});
console.log(`${observations.length} upstream code-body observations; evidence: ${out}`);
