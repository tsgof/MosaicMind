import assert from 'node:assert/strict';

export async function checkNativeSelectionToolbar(page, { call, noteId, body, check, shot }) {
  const original = await body.inputValue(), firstLine = original.split('\n')[0];
  assert.equal(firstLine, '表格桌面验收');
  await body.focus();
  await page.keyboard.press('Control+Home');
  await page.keyboard.press('Shift+End');
  await page.keyboard.press('Alt+F10');
  const bar = page.getByRole('toolbar', { name: '选区格式' });
  const bold = bar.getByRole('button', { name: '加粗', exact: true });
  await bold.waitFor();
  check('native compatible selection toolbar receives real keyboard focus', await bold.evaluate(node => node === document.activeElement));
  await shot('selection-toolbar-native');
  await page.keyboard.press('Escape');
  check('native Escape returns focus and preserves textarea selection', await body.evaluate(node => node === document.activeElement && node.selectionStart === 0 && node.selectionEnd === node.value.indexOf('\n')));
  await page.keyboard.press('Alt+F10');
  await bold.waitFor();
  await page.keyboard.press('Enter');
  const expected = `**${firstLine}**${original.slice(firstLine.length)}`;
  check('native format action changes only the exact selected text', await body.inputValue() === expected);
  await page.keyboard.press('Control+z');
  check('native selection format has one exact source undo', await body.inputValue() === original);

  const state = await call('notes_state', { projectId: null, noteId });
  const command = { projectId: null, noteId, sessionId: state.sessionId, localVersion: state.localVersion,
    expectedRevision: state.revision, operationId: crypto.randomUUID(),
    plan: { source: original, eol: 'lf', selections: [{ anchor: 0, head: firstLine.length }], action: { kind: 'basic', command: 'bold' } } };
  const receipt = await call('markdown_format_v1', command);
  check('native SDK format uses the same original source delta as the floating action', receipt.state === 'draft_applied' && await body.inputValue() === expected);
  assert.deepEqual(await call('markdown_format_v1', command), receipt);
  check('native SDK format rejects stale version and preserves the original idempotent result',
    (await call('markdown_format_v1', { ...command, operationId: crypto.randomUUID() })).state === 'conflict' && await body.inputValue() === expected);
  await page.getByRole('button', { name: '撤销编辑', exact: true }).click();
  check('native SDK format and floating toolbar share the editor undo chain', await body.inputValue() === original);
}
