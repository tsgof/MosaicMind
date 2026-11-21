import { fixture } from './cherry-code-language-fixture.mjs';
import { longCode } from './cherry-code-fold-fixture.mjs';
import { selectMarkdownDisplay } from './select-markdown-display.mjs';

export async function checkCodeLanguage(page, check, shot) {
  const document =
    fixture +
    '\n```js\n' +
    longCode +
    '\n```\n\n> ```js\n> 引用\n> ```\n\n```mermaid\nflowchart LR\n A --> B\n```\n\n```js\n未闭合\n';
  const source = () => page.evaluate(() => window.editorAcceptance.store.getState().draft.content.source);
  const editSource = (insert, replace = false) =>
    page.evaluate(
      ({ insert, replace }) => {
        const view = window.editorAcceptance.view();
        view.dispatch({ changes: { from: 0, to: replace ? view.state.doc.length : 0, insert } });
      },
      { insert, replace },
    );
  await page.evaluate(() => {
    window.document.documentElement.dataset.theme = 'light';
  });
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await editSource(document, true);
  const block = (body, index = 0) => page.locator('.preview-code').filter({ hasText: body }).nth(index);
  const select = (code) => code.getByRole('combobox', { name: '切换代码块语言' });
  const duplicate = block('const marker', 1);
  const body = duplicate.locator('pre');
  const second = select(duplicate);
  const wait = (control, expected) =>
    control.locator(`option:checked[value="${expected}"]`).waitFor({ state: 'attached' });
  const undo = () => page.getByRole('button', { name: '撤销编辑', exact: true }).click();
  const choose = async (control, option) => {
    await control.focus();
    await control.selectOption(option);
  };
  await duplicate.waitFor();
  await wait(second, 'javascript');
  await page.locator('.markdown-preview-body h1').hover();
  check(
    'selector does not visually compete with the label before hover',
    await second.evaluate((el) => getComputedStyle(el).opacity === '0'),
  );
  await shot('r02-01-before-hover');
  const before = await body.boundingBox();
  await body.hover();
  const b = await second.boundingBox();
  check(
    'hover reveals native select at code top left without moving code',
    (await second.evaluate((el) => el.tagName === 'SELECT' && getComputedStyle(el).opacity === '1')) &&
      b.y < before.y &&
      Math.abs(b.x - before.x) <= 14 &&
      (await body.boundingBox()).y === before.y,
  );
  await second.focus();
  check(
    'all 131 upstream ordinary choices and the disabled placeholder appear, not Mermaid',
    await second.evaluate(
      (el) =>
        el.options.length === 132 && el.options[0].disabled && ![...el.options].some((o) => o.value === 'mermaid'),
    ),
  );
  await shot('r02-02-hover-select');
  await second.click();
  await second.press('Escape');
  check('opening and cancelling the native selector does not write', (await source()) === document);
  await second.press('ArrowDown');
  await wait(second, 'typescript');
  check(
    'native keyboard choice replaces only the second duplicate',
    (await source()) === document.replace(/(```javascript[\s\S]*?```\n\n)```javascript/u, '$1```typescript'),
  );
  await shot('r02-03-keyboard-applied');
  await undo();
  await wait(second, 'javascript');
  check('single undo restores the exact duplicate fixture', (await source()) === document);

  const unlabelled = select(block('unlabelled'));
  await wait(unlabelled, '');
  await choose(unlabelled, 'python');
  await wait(unlabelled, 'python');
  check(
    'language added to blank fence without losing the first code line',
    (await source()) === document.replace('```\nunlabelled', '```python\nunlabelled'),
  );
  await undo();
  await wait(unlabelled, '');
  const metadata = select(block('console.log'));
  await choose(metadata, 'rust');
  await wait(metadata, 'rust');
  check(
    'unsupported highlight uses plaintext and preserves title parameter',
    (await source()) === document.replace('javascript title=demo', 'rust title=demo') &&
      (await block('console.log')
        .locator('pre code')
        .evaluate((el) => !el.querySelector('[class^="hljs-"]') && el.textContent === 'console.log(1);')),
  );
  await shot('r02-04-plain-fallback');
  await undo();
  await wait(metadata, 'javascript');
  await page.evaluate(() => window.editorAcceptance.settings.getState().change({ inputMode: 'compatible' }));
  await page.setViewportSize({ width: 760, height: 560 });
  await page.evaluate(() => {
    window.document.documentElement.dataset.theme = 'dark';
  });
  const tilde = select(block('tilde'));
  await choose(tilde, 'c++');
  await wait(tilde, 'c++');
  check(
    'compatible input changes only the tilde fence label',
    (await source()) === document.replace('~~~js\ntilde', '~~~c++\ntilde'),
  );
  await shot('r02-05-compatible-narrow');
  await undo();
  await wait(tilde, 'js');

  const long = block('foldingNeedle');
  const longSelect = select(long);
  const fold = long.getByRole('button', { name: '展开代码块' });
  await fold.waitFor();
  await choose(longSelect, 'python');
  await wait(longSelect, 'python');
  await long.getByRole('button', { name: '复制代码' }).click();
  await long.getByText('已复制', { exact: true }).waitFor();
  check(
    'language change preserves folding and copies whole code',
    (await fold.isVisible()) &&
      (await page.evaluate(async () => (await navigator.clipboard.readText()).replaceAll('\r\n', '\n'))) === longCode,
  );
  await undo();
  await wait(longSelect, 'js');
  check('folded label also undoes exactly once', (await source()) === document);
  check(
    'nested, unclosed and Mermaid targets have no selector',
    !(await select(block('引用')).count()) &&
      !(await select(block('未闭合')).count()) &&
      !(await page.locator('.markdown-mermaid .cherry-code-preview-lang-select').count()),
  );

  const stale = select(block('unknown'));
  await stale.focus();
  await editSource('外部变化\n\n');
  // Dispatch before the debounced preview changes, while intent still refers to old snapshot.
  await stale.selectOption('python');
  check(
    'old native choice after source mutation cannot target a shifted block',
    (await source()) === '外部变化\n\n' + document,
  );
  await undo();
  await wait(stale, '');

  const snapshot = await page.evaluate(() => {
    const { session } = window.editorAcceptance.store.getState();
    return {
      projectId: null,
      noteId: session.noteId,
      sessionId: session.sessionId,
      localVersion: session.localVersion,
      expectedRevision: session.baseRevision,
    };
  });
  const call = (name, args) =>
    page.evaluate(
      async ({ name, args }) => {
        const response = await window.editorAcceptance.mcp.handle({
          jsonrpc: '2.0',
          id: 33,
          method: 'tools/call',
          params: { name, arguments: args },
        });
        return response.result?.structuredContent ?? response.error;
      },
      { name, args },
    );
  const query = await call('markdown_code_language_query_v1', snapshot);
  check(
    'MCP reports exactly eligible label coordinates without code',
    query.blocks.length === 7 && !JSON.stringify(query).includes('保持'),
  );
  const target = query.blocks[3];
  const command = {
    ...snapshot,
    operationId: crypto.randomUUID(),
    plan: { source: document, blockFrom: target.blockFrom, expected: target.expected, language: 'csharp' },
  };
  const receipt = await call('markdown_code_language_set_v1', command);
  await wait(stale, 'csharp');
  check(
    'MCP uses the same mounted source transaction and original receipt',
    receipt.state === 'draft_applied' &&
      (await source()) === document.replace('```unregistered', '```csharp') &&
      JSON.stringify(await call('markdown_code_language_set_v1', command)) === JSON.stringify(receipt),
  );
  check(
    'new operation against previous snapshot conflicts',
    (await call('markdown_code_language_set_v1', { ...command, operationId: crypto.randomUUID() })).state ===
      'conflict',
  );
  await undo();
  await wait(stale, '');
  check('MCP edit uses the shared undo', (await source()) === document);
  await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' });
  await second.focus();
  check(
    'forced colors uses visible system select with focus in a narrow window',
    await second.evaluate(
      (el) =>
        getComputedStyle(el).appearance !== 'none' &&
        getComputedStyle(el).opacity === '1' &&
        el === window.document.activeElement,
    ),
  );
  await shot('r02-06-forced-colors');
  await selectMarkdownDisplay(page, '阅读预览');
  check(
    'reading never exposes the source-writing selector',
    (await page.getByRole('combobox', { name: '切换代码块语言' }).count()) === 0,
  );
  await shot('r02-07-reading');
  await selectMarkdownDisplay(page, '分栏');
  await page.evaluate(() => window.editorAcceptance.renderEditor(true));
  await page.getByRole('combobox', { name: '切换代码块语言' }).first().waitFor({ state: 'detached' });
  check('read-only split never exposes the selector', (await source()) === document);
}
