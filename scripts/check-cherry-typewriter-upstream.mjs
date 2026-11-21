import assert from 'node:assert/strict';
import { runCherryUpstream } from './cherry-upstream-browser.mjs';
import { typewriterFixture as fixture } from './cherry-typewriter-fixture.mjs';

const { out, observations } = await runCherryUpstream({
  feature: 'typewriter', fixture,
  async exercise({ page, address, observations, screenshot }) {
    const editor = page.locator('.cm-content');
    const scroller = page.locator('.cm-scroller');
    const selector = '.cherry-editor-writing-style--typewriter';
    const frames = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const session = async (query = '') => {
      await page.goto(address + query);
      await page.waitForFunction(() => !!window.cherry?.editor?.editor?.view);
    };
    const style = value => page.evaluate(value => window.cherry.setWritingStyle(value), value);
    const caret = (marker, tail = false) => page.evaluate(({ marker, tail }) => {
      const { view } = window.cherry.editor.editor;
      const from = view.state.doc.toString().indexOf(marker);
      view.focus();
      view.dispatch({ selection: { anchor: from + (tail ? marker.length : 0) }, scrollIntoView: true });
    }, { marker, tail });
    const geometry = () => page.evaluate(() => {
      const { view } = window.cherry.editor.editor, { scrollDOM, state } = view;
      const pos = state.selection.main.head, box = view.coordsAtPos(pos);
      const style = getComputedStyle(scrollDOM), preview = document.querySelector('.cherry-previewer');
      return { source: state.doc.toString(), selection: pos, line: state.doc.lineAt(pos).number,
        y: box ? ((box.top + box.bottom) / 2 - scrollDOM.getBoundingClientRect().top) / scrollDOM.clientHeight : null,
        top: scrollDOM.scrollTop, height: scrollDOM.clientHeight, paddingTop: parseFloat(style.paddingTop),
        paddingBottom: parseFloat(style.paddingBottom), previewScroll: preview?.scrollTop ?? null,
        toolbar: [...document.querySelectorAll('.cherry-toolbar .cherry-toolbar-button')].map(e => e.title) };
    });
    const observe = async (name, image = false) => {
      await frames();
      const g = await geometry();
      observations.push({ name, ...g });
      if (image) await screenshot(name);
      return g;
    };
    const anchor = async () => page.waitForFunction(() => {
      const { view } = window.cherry.editor.editor, box = view.coordsAtPos(view.state.selection.main.head), s = view.scrollDOM;
      return box && Math.abs((box.top + box.bottom) / 2 - s.getBoundingClientRect().top - 0.4 * s.clientHeight) <= 3;
    });
    const checkAnchor = async name => { await anchor(); const g = await observe(name, true); assert.ok(Math.abs(g.y - .4) < .01); return g; };

    await page.setViewportSize({ width: 1200, height: 700 });
    await session();
    const before = await observe('01-default-normal', true);
    assert.equal(await page.locator(selector).count(), 0);
    assert.equal(before.source, fixture);
    await style('typewriter');
    await page.locator(selector).waitFor();
    const first = await checkAnchor('02-first-line');
    assert.equal(first.source, fixture);
    assert.equal(first.selection, before.selection);
    assert.deepEqual(first.toolbar, before.toolbar);
    assert.ok(Math.abs(first.paddingTop / first.height - .4) < .002);
    assert.ok(Math.abs(first.paddingBottom / first.height - .6) < .002);
    await caret('Final synthetic row.', true);
    assert.equal((await checkAnchor('03-last-line')).selection, fixture.length);
    await caret('Marker 10:');
    const start = await checkAnchor('04-wrap-start');
    await caret('A soft wrapped paragraph. '.repeat(12), true);
    const end = await checkAnchor('05-wrap-end');
    assert.equal(start.line, end.line);
    assert.ok(end.top > start.top + 20);
    await editor.press('ArrowUp');
    await checkAnchor('06-arrow-up');
    const box = await scroller.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    const at = (await geometry()).top;
    await page.mouse.wheel(0, 260);
    await page.waitForFunction(at => window.cherry.editor.editor.view.scrollDOM.scrollTop > at + 150, at);
    const away = await observe('07-wheel-away', true);
    assert.ok(away.y === null || Math.abs(away.y - .4) > .15);
    await frames();
    assert.equal((await geometry()).top, away.top);
    await editor.press('ArrowRight');
    await checkAnchor('08-arrow-reanchors');
    await editor.press('z');
    const typed = await checkAnchor('09-type-reanchors');
    assert.equal(typed.source.length, fixture.length + 1);
    await editor.press('Control+z');
    assert.equal((await checkAnchor('10-undo')).source, fixture);
    await page.locator('.cherry-toolbar-search').click();
    const search = page.locator('.cherry-searcher__input');
    await search.waitFor();
    await search.fill('Final synthetic row.');
    await page.waitForFunction(() => /\/\s*1$/.test(document.querySelector('.cherry-searcher__counter')?.textContent ?? ''));
    await search.press('Enter');
    const jumped = await observe('11-find-jump', true);
    assert.equal(jumped.line, fixture.split('\n').length);
    assert.equal(jumped.source, fixture);
    assert.ok(jumped.y !== null && Math.abs(jumped.y - .4) < .01);
    await search.fill('');
    await search.press('Escape');
    await search.waitFor({ state: 'hidden' });
    await style('normal');
    const normal = await observe('12-disable', true);
    assert.equal(await page.locator(selector).count(), 0);
    assert.equal(normal.paddingTop, before.paddingTop);
    assert.equal(normal.paddingBottom, before.paddingBottom);
    assert.equal(normal.source, fixture);
    await page.setViewportSize({ width: 640, height: 560 });
    await session('?mode=editOnly&theme=dark');
    await style('typewriter');
    await checkAnchor('13-narrow-dark-source');
    await style('focus');
    const focus = await observe('14-original-focus-is-distinct', true);
    assert.equal(await page.locator('.cherry-editor-writing-style--focus').count(), 1);
    assert.equal(focus.source, fixture);
  },
});
console.log(`${observations.length} Cherry typewriter observations; evidence: ${out}`);
