import assert from 'node:assert/strict';
import { runCherryUpstream } from './cherry-upstream-browser.mjs';
import { withCherryTestBrowser } from './cherry-test-browser.mjs';

const fixture = [
  '{汉字|hàn zì}',
  '这是 {例子|example} 后文',
  '这是{连写|joined}正文',
  '{句末|period}。',
  '{甲|a} {乙|b}',
  '{甲|a}  {乙|b}',
  '`{代码|code}`',
  String.raw`\{转义|escaped}`,
  '{一|a|b}',
  '模板 {name|fallback} 仍可能是普通文字',
  '{上下|first\nsecond}',
].join('\n\n');

const result = await runCherryUpstream({
  feature: 'ruby', fixture, withBrowser: withCherryTestBrowser,
  async exercise({ page, address, observations, screenshot }) {
    await page.setViewportSize({ width: 1200, height: 760 });
    await page.goto(address);
    const preview = page.locator('.cherry-previewer');
    const opener = page.locator('.cherry-toolbar-pinyin');
    const editor = page.locator('.cm-content').first();
    await opener.waitFor();
    const toolbar = await opener.evaluate((node) => ({ html: node.outerHTML,
      previous: node.previousElementSibling?.className, next: node.nextElementSibling?.className }));
    observations.push({ name: 'default-toolbar', ...toolbar });
    await preview.locator('ruby').first().waitFor();
    const parsed = await preview.locator('p').evaluateAll(nodes => nodes.map(node => ({ text: node.textContent,
      units: [...node.querySelectorAll('ruby')].map(ruby => [ruby.firstChild?.textContent, ruby.querySelector('rt')?.textContent]),
    })));
    assert.deepEqual(parsed.map(entry => entry.units.length), [1, 1, 0, 0, 1, 1, 0, 0, 0, 1, 0]);
    assert.deepEqual(parsed[0].units[0], ['汉字', 'hàn zì']);
    observations.push({ name: 'grammar', fixture, parsed });
    await screenshot('01-default-light');
    await page.goto(`${address}?theme=dark`);
    await preview.locator('ruby').first().waitFor();
    await screenshot('02-default-dark');
    await page.goto(`${address}?mode=previewOnly`);
    await preview.locator('ruby').first().waitFor();
    assert.equal(await opener.isVisible(), false);
    observations.push({ name: 'preview-only-renders-without-edit-button' });
    await screenshot('02b-preview-only');
    await page.goto(address);

    const selectAll = async (value) => {
      await page.evaluate(value => window.cherry.setMarkdown(value), value);
      await editor.press('Control+Home');
      await editor.press('Control+a');
    };
    const editorState = () => page.evaluate(() => {
      const { state } = window.cherry.editor.editor.view;
      const { from, to } = state.selection.main;
      return { source: state.doc.toString(), selection: state.doc.sliceString(from, to), from, to };
    });
    await selectAll('重阳');
    assert.equal((await editorState()).selection, '重阳');
    await opener.click();
    await page.waitForFunction(() => window.cherry.getMarkdown() === ' { 重阳 | 重阳 } ');
    const inserted = await editorState();
    assert.equal(inserted.source, ' { 重阳 | 重阳 } ');
    observations.push({ name: 'wrap-selection', ...inserted });
    await screenshot('03-selection-after-insert');
    await opener.click();
    await page.waitForFunction(() => window.cherry.getMarkdown() === '重阳');
    const removed = await editorState();
    assert.equal(removed.source, '重阳');
    observations.push({ name: 'toggle-removes-markup', ...removed });
    await editor.press('Control+z');
    const undo = await editorState();
    assert.equal(undo.source, inserted.source);
    observations.push({ name: 'undo-toggle', ...undo });

    await page.evaluate(() => window.cherry.setMarkdown(''));
    await editor.press('Control+Home');
    await opener.click();
    await page.waitForFunction(() => window.cherry.getMarkdown() === ' { 拼音 | 拼音 } ');
    const blank = await editorState();
    assert.equal(blank.source, ' { 拼音 | 拼音 } ');
    observations.push({ name: 'empty-selection', ...blank });
    await screenshot('04-empty-selection');
    await editor.press('Control+z');
    await page.waitForFunction(() => window.cherry.getMarkdown() === '');
    observations.push({ name: 'undo-single-insertion', ...await editorState() });
  },
});
console.log(`${result.observations.length} upstream Ruby observations; evidence: ${result.out}`);
