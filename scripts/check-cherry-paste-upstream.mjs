import assert from 'node:assert/strict';
import { runCherryUpstream } from './cherry-upstream-browser.mjs';

const fixture = '格式目标\n\n# 格式与双栏验收\n\n末尾原文  \n';
const { out, observations } = await runCherryUpstream({
  feature: 'paste',
  fixture,
  async exercise({ page, address, observations, screenshot }) {
    const bubble = page.locator('.cherry-switch-paste');
    const reset = async (url = address, viewport = { width: 1200, height: 760 }) => {
      await page.setViewportSize(viewport);
      await page.goto(url);
      await page.locator('.cm-content').click();
      await page.keyboard.press('Control+Home');
    };
    const paste = (html = '<b>粘贴重点</b>', plain = '粘贴重点') =>
      page.locator('.cm-content').evaluate(
        (target, { html, plain }) => {
          const clipboard = new DataTransfer();
          clipboard.setData('text/html', html);
          if (plain !== null) clipboard.setData('text/plain', plain);
          target.focus();
          target.dispatchEvent(
            new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: clipboard }),
          );
        },
        { html, plain },
      );
    const snap = async (name, saveScreenshot = false) => {
      const observation = await page.evaluate(() => {
        const bubble = document.querySelector('.cherry-switch-paste');
        const cm = window.cherry?.editor?.editor;
        return {
          source: cm?.state.doc.toString() ?? cherry.getValue(),
          selection: cm?.state.selection.main.toJSON(),
          scroll: cm?.scrollDOM.scrollTop,
          active: document.activeElement.className,
          stored: localStorage.getItem('cherry-paste-type'),
          visible: !!bubble && getComputedStyle(bubble).display !== 'none',
          position: bubble && {
            top: bubble.style.top,
            bottom: bubble.style.bottom,
            marginTop: bubble.style.marginTop,
            rect: bubble.getBoundingClientRect().toJSON(),
          },
          buttons:
            bubble &&
            [...bubble.children].map((node) => ({
              text: node.innerText,
              tag: node.tagName,
              title: node.title,
              tabIndex: node.tabIndex,
              active: node.classList.contains('active'),
            })),
        };
      });
      observations.push({ name, ...observation });
      if (saveScreenshot) await screenshot(name);
      return observation;
    };
    await reset();
    await paste();
    await bubble.waitFor({ state: 'visible' });
    const md = await snap('01-split-light-markdown', true);
    assert.equal(md.source, '**粘贴重点**' + (await page.evaluate(() => window.fixture)));
    assert.deepEqual(md.selection, { anchor: 0, head: 8 });
    assert.deepEqual(
      md.buttons.map((item) => item.text),
      ['TEXT', 'Markdown'],
    );
    await bubble.getByText('TEXT', { exact: true }).click();
    const text = await snap('02-split-light-text', true);
    assert.equal(text.source, md.source.replace('**粘贴重点**', '粘贴重点'));
    await bubble.getByText('Markdown', { exact: true }).click();
    assert.equal((await snap('03-back-to-markdown', true)).source, md.source);
    await bubble.getByText('TEXT', { exact: true }).click();
    await page.keyboard.press('Control+z');
    await snap('04-first-undo');
    await page.keyboard.press('Control+z');
    await snap('05-second-undo');
    await reset(address + '?mode=editOnly&theme=dark', { width: 640, height: 560 });
    await paste();
    await bubble.waitFor({ state: 'visible' });
    const restored = await snap('06-edit-dark-text-remembered', true);
    assert.ok(restored.visible && !restored.source.includes('**粘贴重点**'));
    await page.keyboard.press('Escape');
    await snap('07-escape');
    await page.keyboard.press('Tab');
    await snap('08-tab');
    await page.keyboard.press('ArrowRight');
    await snap('09-selection-change');
    await page.keyboard.press('x');
    await snap('10-input-after');
    await paste('<span>相同</span>', '相同');
    assert.ok(!(await snap('11-same-result')).visible);
    await page.evaluate(() => localStorage.removeItem('cherry-paste-type'));
    await paste('<b>无纯文本项</b>', '');
    await snap('12-empty-text');
    await bubble.getByText('TEXT', { exact: true }).click();
    const empty = await snap('13-empty-text-selected');
    assert.ok(!empty.source.includes('无纯文本项'));
    await page.evaluate(() => localStorage.removeItem('cherry-paste-type'));
    await reset();
    await paste();
    await bubble.waitFor({ state: 'visible' });
    await bubble.getByText('Markdown', { exact: true }).click();
    assert.equal((await snap('14-current-option-noop')).source, md.source);
    await page.keyboard.press('ArrowRight');
    await snap('15-cursor-key-after-active-click');
    await page.locator('.cm-content').focus();
    await page.keyboard.press('ArrowRight');
    const moved = await snap('16-focused-cursor-change');
    assert.equal(moved.source, md.source);
    assert.ok(!moved.visible);
    await reset();
    await paste();
    await bubble.waitFor({ state: 'visible' });
    await page.keyboard.press('Control+z');
    const undo = await snap('17-initial-markdown-undo');
    assert.equal(undo.source, await page.evaluate(() => window.fixture));
    assert.ok(!undo.visible);
    await reset();
    await paste('<b>起点</b><br>' + '长段落<br>'.repeat(30), '起点\n' + '长段落\n'.repeat(30));
    await bubble.waitFor({ state: 'visible' });
    await snap('18-before-scroll', true);
    await page.locator('.cm-scroller').evaluate((scroller) => (scroller.scrollTop = 120));
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const scrolled = await snap('19-after-scroll', true);
    assert.equal(scrolled.scroll, 120);
    assert.equal(scrolled.position.marginTop, '-120px');
    await reset();
    await paste();
    await bubble.getByText('TEXT', { exact: true }).click();
    await page.locator('.cm-content').focus();
    await page.keyboard.press('Control+z');
    await snap('20-undo-text-with-editor-focus');
    await page.keyboard.press('Control+z');
    await snap('21-second-undo-with-editor-focus');
    await paste('<b>仅HTML</b>', null);
    await bubble.waitFor({ state: 'visible' });
    await bubble.getByText('TEXT', { exact: true }).click();
    assert.ok(!(await snap('22-html-only-text-option')).source.includes('仅HTML'));
  },
});
console.log(`${observations.length} upstream observations; evidence: ${out}`);
