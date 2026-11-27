import assert from 'node:assert/strict';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';

const fixture = '# First\n\nSecond paragraph\n\nThird paragraph';

export async function checkPreviewHighlight(page, { browser, setInput, check, shot }) {
  await selectMarkdownDisplay(page, '分栏');
  const pane = page.locator('.markdown-preview-pane');
  const marked = pane.locator('.cherry-highlight-line');
  for (const input of ['standard', 'compatible']) {
    await setInput(input);
    const body = page.locator(input === 'standard' ? '.markdown-source .cm-content' : 'textarea.markdown-native-input');
    if (input === 'standard') await body.fill(fixture);
    await pane.getByText('Third paragraph', { exact: true }).waitFor();
    if (browser && input === 'compatible') {
      await page.setViewportSize({ width: 740, height: 760 });
      await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
      await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' });
    }
    if (input === 'compatible') {
      await page.locator('.markdown-source .cm-content').evaluate(node => {
        const view = node.cmTile.root.view;
        view.dispatch({ selection: { anchor: view.state.doc.length } });
      });
      await body.press('End');
    } else await body.press('Control+End');
    await marked.filter({ hasText: 'Third paragraph' }).waitFor();
    assert.deepEqual(await marked.allTextContents(), ['Third paragraph']);
    await shot(`preview-highlight-${input}`);
    if (browser && input === 'compatible') {
      assert.deepEqual(await marked.evaluate(node => {
        const css = getComputedStyle(node);
        return [css.animationName, css.outlineStyle];
      }), ['none', 'solid']);
    }
    await marked.waitFor({ state: 'detached' });
    check(`preview highlights the caret block temporarily (${input})`, true);
  }
  await setInput('standard');
  await page.locator('.markdown-source .cm-content').press('Control+Home');
  await marked.filter({ hasText: 'First' }).waitFor();
  await selectMarkdownDisplay(page, '阅读预览');
  assert.equal(await marked.count(), 0);
  check('preview highlight clears when leaving split mode', true);
  if (browser) await page.emulateMedia({ forcedColors: 'none', reducedMotion: 'no-preference' });
  await selectMarkdownDisplay(page, '源码');
}
