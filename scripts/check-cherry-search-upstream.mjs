import assert from 'node:assert/strict';
import { runCherryUpstream } from './cherry-upstream-browser.mjs';

import { searchFixture as fixture } from './cherry-workbench-source.mjs';
const { out, observations } = await runCherryUpstream({
  feature: 'search',
  fixture,
  async exercise({ page, address, observations, screenshot }) {
    const body = page.locator('.cm-content'),
      panel = page.locator('.cherry-searcher');
    const query = panel.locator('.cherry-searcher__input');
    const replacement = panel.locator('.cherry-searcher__replace-input');
    const counter = panel.locator('.cherry-searcher__counter');
    const word = panel.locator('[data-type="wholeWord"]');
    const regex = panel.locator('[data-type="useRegex"]');
    const sensitive = panel.locator('[data-type="caseSensitive"]');
    const select = panel.getByRole('button', { name: '选中全部匹配', exact: true });
    const snap = async (name, shot = false) => {
      const observed = await page.evaluate(() => {
        const cm = window.cherry.editor.editor;
        const panel = document.querySelector('.cherry-searcher');
        const isShown = (element) =>
          !!element?.getClientRects().length && getComputedStyle(element).visibility !== 'hidden';
        return {
          source: cm.state.doc.toString(),
          ranges: cm.state.selection.ranges.map((range) => [range.from, range.to]),
          active: document.activeElement.className,
          visible: isShown(panel),
          replacementVisible: isShown(panel?.querySelector('.cherry-searcher__replace-input')),
          counter: panel?.querySelector('.cherry-searcher__counter')?.textContent,
          controls: [...(panel?.querySelectorAll('input,button') ?? [])].map((node) => ({
            name: node.title || node.textContent || node.placeholder || node.getAttribute('aria-label'),
            visible: isShown(node),
            disabled: node.disabled,
            pressed: node.getAttribute('aria-pressed'),
          })),
        };
      });
      observations.push({ name, ...observed });
      if (shot) await screenshot(name);
      return observed;
    };
    const waitCount = (count) =>
      page.waitForFunction(
        (count) => document.querySelector('.cherry-searcher__counter')?.textContent?.split('/')[1] === String(count),
        count,
      );
    const fill = async (value, count) => {
      await query.fill(value);
      await waitCount(count);
    };
    const reset = async (url = address) => {
      await page.goto(url);
      await body.click();
      await page.keyboard.press('Control+Home');
    };

    await page.setViewportSize({ width: 1200, height: 760 });
    await reset();
    await page.locator('.cherry-toolbar-search').click();
    await query.waitFor();
    const initial = await snap('01-split-light-collapsed', true);
    assert.ok(initial.visible && !initial.replacementVisible);
    assert.deepEqual(
      initial.controls.filter((item) => item.pressed !== null).map((item) => [item.name, item.pressed]),
      [
        ['区分大小写搜索', 'false'],
        ['全字匹配搜索', 'false'],
        ['正则表达式搜索', 'false'],
      ],
    );
    await fill('cat', 10);
    await word.click();
    await waitCount(7);
    await snap('02-whole-word-ascii', true);
    await sensitive.click();
    await waitCount(6);
    const caseMatch = await snap('03-whole-word-case-sensitive');
    assert.equal(caseMatch.source, fixture);
    await fill('中文', 0);
    await snap('04-whole-word-chinese-zero', true);
    await word.click();
    await waitCount(5);
    await snap('05-literal-chinese');
    await fill('aa', 2);
    await snap('06-non-overlapping-aa');
    await fill('cat', 9);
    const before = await counter.innerText();
    await query.press('Enter');
    assert.notEqual(await counter.innerText(), before);
    await query.press('Shift+Enter');
    assert.equal(await counter.innerText(), before);
    await snap('07-keyboard-next-previous');
    await query.press('Control+h');
    await replacement.waitFor();
    assert.ok(await replacement.evaluate((node) => node === document.activeElement));
    await fill('not present', 0);
    assert.ok(await select.isDisabled());
    await snap('08-empty-select-all-disabled', true);
    await fill('cat', 9);
    await snap('09-split-light-expanded', true);
    await select.press('Enter');
    await panel.waitFor({ state: 'hidden' });
    const selected = await snap('10-multiple-ranges', true);
    const exactCat = [...fixture.matchAll(/cat/g)].map((match) => [match.index, match.index + 3]);
    assert.deepEqual(selected.ranges, exactCat);
    assert.equal(selected.source, fixture);
    assert.match(selected.active, /cm-content/);
    await page.keyboard.type('X');
    assert.equal((await snap('11-typing-uses-all-ranges')).source, fixture.replaceAll('cat', 'X'));
    await page.keyboard.press('Control+z');
    assert.equal((await snap('12-undo-typing')).source, fixture);

    await page.setViewportSize({ width: 640, height: 560 });
    await reset(address + '?mode=editOnly&theme=dark');
    await body.press('Control+h');
    await replacement.waitFor();
    await fill('cat-([0-9]+)', 0);
    await regex.click();
    await waitCount(2);
    await snap('13-edit-dark-regex', true);
    await fill('[', 0);
    assert.ok(await select.isDisabled());
    await snap('14-invalid-regex', true);
    // The counter cannot distinguish queries with the same number of matches. Dispatch
    // input and click in one browser task to reproduce confirmation before debounce.
    await fill('cat-([0-9]+)', 2);
    await replacement.fill('编号$1');
    await query.evaluate((input) => {
      input.value = 'aaa';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.closest('.cherry-searcher').querySelector('[data-action="replaceAll"]').click();
    });
    const staleRegex = fixture.replace(/cat-[0-9]+/g, '编号$1');
    assert.equal((await snap('15-same-count-replace-before-debounce', true)).source, staleRegex);
    await reset(address + '?mode=editOnly&theme=dark');
    await body.press('Control+h');
    await replacement.waitFor();
    await query.fill('cat-([0-9]+)');
    await regex.click();
    await waitCount(2);
    await replacement.fill('编号$1');
    await panel.locator('[data-action="replaceAll"]').click();
    assert.equal((await snap('16-regex-replacement-dollar-1', true)).source, staleRegex);
    await replacement.fill('');
    await query.fill('');
    await query.press('Escape');
    await panel.waitFor({ state: 'hidden' });
    assert.match((await snap('17-escape-returns-to-source')).active, /cm-content/);
    if (process.argv.includes('--zero-width-negative')) {
      await reset(address + '?mode=editOnly&theme=dark');
      await body.press('Control+h');
      await replacement.waitFor();
      await query.fill('(?=cat-)');
      await regex.click();
      await waitCount(2);
      await snap('18-zero-width-counter', true);
      await select.click();
      const zeroWidth = await snap('19-zero-width-selections');
      assert.deepEqual(
        zeroWidth.ranges,
        [...fixture.matchAll(/(?=cat-)/g)].map((match) => [match.index, match.index]),
      );
      // The shared gate rejects the error emitted by upstream's mark decoration plugin.
    }
  },
});
console.log(`${observations.length} upstream search observations; evidence: ${out}`);
