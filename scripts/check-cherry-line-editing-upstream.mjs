import { runCherryUpstream } from './cherry-upstream-browser.mjs';
import { withCherryTestBrowser } from './cherry-test-browser.mjs';
import { checkExistingLineEditing, lineEditingFixture } from './cherry-line-editing-cases.mjs';

const result = await runCherryUpstream({
  feature: 'line-editing', fixture: lineEditingFixture, withBrowser: withCherryTestBrowser,
  async exercise({ page, address, screenshot, observations }) {
    await page.goto(address);
    const editor = page.locator('.cm-content').first();
    const read = () => page.evaluate(() => {
      const { doc, selection } = window.cherry.editor.editor.view.state;
      return { source: doc.toString(), head: selection.main.head };
    });
    await checkExistingLineEditing(editor, read, result => observations.push(result));
    await page.locator('.cherry-toolbar-command').click();
    await page.locator('.shortcut-tab[data-tab="static"]').click();
    await screenshot('builtin-rows');
  },
});
console.log(JSON.stringify(result.observations));
console.log(result.out);
