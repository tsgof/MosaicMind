import assert from 'node:assert/strict';
import { fixture } from './cherry-code-language-fixture.mjs';
import { waitForSavedMarkdown } from './wait-for-saved-markdown.mjs';

export async function checkNativeCodeLanguage(page, { call, noteId, body, button, check, shot }) {
  await body.fill(fixture);
  await waitForSavedMarkdown(page, fixture);
  const second = page.locator('.preview-code').filter({ hasText: 'const marker' }).nth(1);
  const select = second.getByRole('combobox', { name: '切换代码块语言' });
  const chosen = (value) =>
    select.locator(`option:checked[value=${JSON.stringify(value)}]`).waitFor({ state: 'attached' });
  await chosen('javascript');
  await second.locator('pre').hover();
  await select.focus();
  check(
    'R02 Release displays the native select with the correct label and no Mermaid choice',
    await select.evaluate(
      (node) => node.tagName === 'SELECT' && node.value === 'javascript' && node.options.length === 132,
    ),
  );
  await shot('r02-native-select');
  await select.press('ArrowDown');
  await chosen('typescript');
  const from = fixture.lastIndexOf('```javascript\nconst marker');
  check(
    'R02 WebView2 keyboard replaces only the second duplicate label',
    (await body.inputValue()) ===
      fixture.slice(0, from) + fixture.slice(from).replace('```javascript', '```typescript'),
  );
  await button('撤销编辑').click();
  await chosen('javascript');
  check('R02 one native undo restores the exact Markdown', (await body.inputValue()) === fixture);
  const state = await call('notes_state', { projectId: null, noteId });
  const snapshot = {
    projectId: null,
    noteId,
    sessionId: state.sessionId,
    localVersion: state.localVersion,
    expectedRevision: state.revision,
  };
  const query = await call('markdown_code_language_query_v1', snapshot);
  const target = query.blocks.find((block) => block.blockFrom === fixture.indexOf('```javascript title=demo'));
  check(
    'R02 named-pipe SDK verifies eligible label range without exposing code',
    query.result.state === 'queried' &&
      query.blocks.length === 6 &&
      target?.expected === 'javascript' &&
      !JSON.stringify(query).includes('console.log'),
  );
  const args = {
    ...snapshot,
    operationId: crypto.randomUUID(),
    plan: { source: fixture, blockFrom: target.blockFrom, expected: target.expected, language: 'rust' },
  };
  const expected = fixture.replace('```javascript title=demo', '```rust title=demo');
  const receipt = await call('markdown_code_language_set_v1', args);
  check(
    'R02 real SDK updates only the raw label and preserves attached parameters',
    receipt.state === 'draft_applied' && (await body.inputValue()) === expected,
  );
  assert.deepEqual(await call('markdown_code_language_set_v1', args), receipt);
  check(
    'R02 repeated SDK operation returns original receipt; a new stale operation conflicts',
    (await call('markdown_code_language_set_v1', { ...args, operationId: crypto.randomUUID() })).state === 'conflict',
  );
  await waitForSavedMarkdown(page, expected);
  const plaintext = page.locator('.preview-code').filter({ hasText: 'console.log(1);' });
  await plaintext.locator('.preview-language').filter({ hasText: 'rust' }).waitFor({ state: 'attached' });
  check(
    'R02 SQLite preserves the exact SDK result and unknown highlighter renders code as text',
    (await body.inputValue()) === expected && !(await plaintext.locator('pre code [class^="hljs-"]').count()),
  );
  await shot('r02-native-sdk');
}

export async function checkNativeCodeLanguageRestart(page, check) {
  const code = page.locator('.preview-code').filter({ hasText: 'console.log(1);' });
  const language = code.locator('.preview-language').filter({ hasText: 'rust' });
  await language.waitFor({ state: 'attached' });
  check('R02 normal restart restores the saved language and code', (await language.textContent()) === 'rust' && (await code.locator('pre code').textContent()) === 'console.log(1);');
}
