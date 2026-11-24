import { openPageEditorOptions } from './page-appearance-controls.mjs';
import { correctHeadingNumbers, numberedHeadingsSource, readHeadingNumbers } from './markdown-heading-number-fixture.mjs';
import { waitForSavedMarkdown } from './wait-for-saved-markdown.mjs';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';

export async function checkNativeHeadingNumbers(page, { body, button, call, noteId, check, shot }) {
  const original = (await body.inputValue()) + '\n\n' + numberedHeadingsSource;
  await body.fill(original);
  await waitForSavedMarkdown(page, original);
  await page.getByRole('heading', { name: '跳级子节', exact: true }).waitFor();
  const snapshot = () => call('notes_state', { projectId: null, noteId });
  const before = await snapshot();
  await openPageEditorOptions(page);
  const toggle = page.getByRole('checkbox', { name: '预览标题编号', exact: true });
  check('WebView2 starts with heading numbering disabled', !await toggle.isChecked() && (await readHeadingNumbers(page)).length === 0);
  await toggle.focus(); await page.keyboard.press('Space');
  check('WebView2 paints all heading numbers from a keyboard toggle', correctHeadingNumbers(await readHeadingNumbers(page)));
  const after = await snapshot();
  check('native preference does not write Markdown or advance document version', await body.inputValue() === original && before.sessionId === after.sessionId && before.localVersion === after.localVersion && before.revision === after.revision);
  await button('页面与阅读').click();
  await selectMarkdownDisplay(page, '阅读预览');
  check('native reading keeps headings accessible by original names', correctHeadingNumbers(await readHeadingNumbers(page)) && await page.getByRole('heading', { name: '重复标题', exact: true }).count() === 2);
  await shot('heading-numbers-native');
  await selectMarkdownDisplay(page, '分栏');
}
