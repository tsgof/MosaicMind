import assert from 'node:assert/strict';
import { runCherryUpstream } from './cherry-upstream-browser.mjs';

import { fixture } from './cherry-list-text-fixture.mjs';

const { out, observations } = await runCherryUpstream({
  feature: 'list-inline',
  fixture,
  async exercise({ page, address, observations, screenshot }) {
    const preview = page.locator('.cherry-previewer');
    const item = (text) => preview.locator('li > p').filter({ hasText: text }).first();
    const duplicate = preview.locator('li > p').filter({ hasText: '重复文本' }).nth(1);
    const active = preview.locator('li > p[contenteditable=true]');
    const away = () => preview.locator('h1').click();
    const read = async (name) => {
      const observation = await page.evaluate(() => {
        const editor = window.cherry.editor.editor.view;
        const node = document.querySelector('.cherry-previewer li > p[contenteditable=true]');
        return {
          source: editor.state.doc.toString(),
          sourceSelection: editor.state.sliceDoc(editor.state.selection.main.from, editor.state.selection.main.to),
          editable: !!node,
          focused: node !== null && node === document.activeElement,
          text: node?.textContent,
          childTags: node ? [...node.children].map((child) => child.tagName) : [],
        };
      });
      observations.push({ name, ...observation });
      await screenshot(name);
      return observation;
    };
    const reopen = async (options = '') => {
      await page.goto(address + options);
      await duplicate.waitFor();
    };
    await page.setViewportSize({ width: 1200, height: 760 });
    await reopen();
    assert.equal(await duplicate.evaluate((node) => node.tabIndex), -1);
    await duplicate.click({ position: { x: 12, y: 10 } });
    assert.equal((await read('01-click-second-duplicate')).focused, true);
    await active.press('End');
    await active.press('x');
    assert.equal((await read('02-input-before-blur')).source, fixture);
    await active.press('Escape');
    assert.equal((await read('03-escape-stays-editing')).focused, true);
    await away();
    assert.equal(
      (await read('04-blur-writes-second-duplicate')).source,
      fixture.replace('- 重复文本\n- 重复文本\n', '- 重复文本\n- 重复文本x\n'),
    );

    await reopen();
    await duplicate.click();
    await active.press('End');
    await active.press('Enter');
    const continued = await read('05-enter-continues-list');
    assert.equal(continued.editable, false);
    assert.equal(continued.source, fixture.replace('- [x] 已完成', '- \n- [x] 已完成'));

    await reopen();
    await item('已完成').click();
    const task = await read('06-checked-task');
    assert.ok(task.editable && task.childTags.includes('SPAN'));
    await active.press('End');
    await active.press('x');
    await away();
    await read('06b-task-text-after-blur');
    await reopen();
    await item('编号列表').click();
    assert.equal((await read('07-ordered-item')).focused, true);
    await active.press('End');
    await active.press('x');
    await away();
    await read('07b-ordered-text-after-blur');
    await reopen();
    await item('粗体').locator('strong').click();
    assert.equal((await read('08-strong-child-click')).editable, false);
    await item('粗体').click({ position: { x: 5, y: 9 } });
    assert.ok((await read('09-formatted-paragraph').then((info) => info.childTags)).includes('STRONG'));
    await away();
    await item('子项').click();
    assert.equal((await read('10-nested-item')).editable, true);
    await away();
    await item('第二段').click();
    assert.equal((await read('11-second-paragraph')).editable, true);
    await away();
    await item('引用列表').click();
    assert.equal((await read('12-quoted-list-excluded')).editable, false);

    await page.setViewportSize({ width: 760, height: 560 });
    await reopen('?theme=dark');
    await duplicate.click();
    assert.equal((await read('13-dark-narrow')).focused, true);
    await reopen('?mode=previewOnly');
    await duplicate.click();
    assert.equal((await read('14-preview-only')).editable, false);
  },
});
console.log(`${observations.length} upstream list observations; evidence: ${out}`);
