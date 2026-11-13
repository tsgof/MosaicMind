import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { verifyHosts } from './mcp-desktop-hosts.mjs';
import { minimalClient } from './mcp-minimal-client.mjs';

export async function featuresPhase(ctx) {

  ctx.check('unapproved client cannot list any content', (await ctx.tool('notes_list', { projectId: null })).error?.code === 'permission_denied');
  await ctx.evaluate(`{for(const text of ['可创建、打开、局部编辑和保存','允许读取当前未保存草稿']){const e=[...document.querySelectorAll('label')].find(e=>e.textContent.includes(text))?.querySelector('input');if(e&&!e.checked)e.click();}}`);
  await ctx.click('授权此连接');
  const source = '# MCP synthetic 🧩  \r\né\r\n```unknown\r\nraw\r\n```\r\n', operationId = crypto.randomUUID();
  const created = await ctx.tool('notes_create', { projectId: null, operationId, title: 'MCP synthetic', source });
  ctx.check('create persists with original operation receipt', created.state === 'committed' && created.revision === 1 && created.noteId === operationId);
  const replay = await ctx.tool('notes_create', { projectId: null, operationId, title: 'MCP synthetic', source });
  ctx.check('same create returns original receipt', replay.correlationId === created.correlationId && replay.noteId === created.noteId);
  ctx.check('operationId cannot be reused for different arguments', (await ctx.tool('notes_create', { projectId: null, operationId, title: 'different', source })).error?.code === 'operation_mismatch');
  const scope = { projectId: null, noteId: created.noteId };
  const principalId = await ctx.evaluate(`[...document.querySelectorAll('label')].find(e=>e.textContent.startsWith('恢复主体')).querySelector('select').options[1].value`);
  ctx.save('mcp-persistent-intents', { principalId, create: { projectId: null, operationId, title: 'MCP synthetic', source }, created });
  ctx.check('scope discovery reveals only the authorized project and actions', (await ctx.tool('scope_get', {})).data.scope?.projectId === null);
  await ctx.click('关闭面板');
  const opened = await ctx.tool('notes_open', scope);
  ctx.check('open returns real session identity', !!opened.sessionId && opened.localVersion === 0);
  await ctx.until(`!!document.querySelector('.cm-content')`);
  const draft = await ctx.tool('notes_read', { ...scope, source: 'draft' });
  ctx.check('draft source retains CRLF combining chars trailing spaces and unknown syntax', draft.data.source === source);
  const patchArgs = { ...scope, operationId: crypto.randomUUID(), sessionId: opened.sessionId, localVersion: 0, expectedRevision: 1, patches: [{ from: 2, to: 5, expected: 'MCP', insert: 'SDK' }] };
  const edited = await ctx.tool('notes_patch', patchArgs);
  ctx.check('patch modifies draft and UI without claiming persisted commit', edited.state === 'draft_applied' && edited.localVersion === 1);
  const committed = await ctx.tool('notes_save', { ...scope, operationId: crypto.randomUUID(), sessionId: opened.sessionId, localVersion: 1, expectedRevision: 1 });
  ctx.check('save verifies original persistent transaction receipt', committed.state === 'committed' && committed.data.receipt?.revision === 2);
  ctx.check('UI text synchronised after external patch', (await ctx.evaluate(`document.querySelector('.cm-content').textContent`)).includes('SDK synthetic'));
  ctx.check('stale local patch is rejected', (await ctx.tool('notes_patch', { ...patchArgs, operationId: crypto.randomUUID() })).state === 'conflict');
  const saved = await ctx.tool('notes_read', { ...scope, source: 'saved' });
  ctx.check('re-read repository verifies exact source', saved.data.source === source.replace('MCP', 'SDK'));
  await ctx.cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'w', code: 'KeyW', windowsVirtualKeyCode: 87, modifiers: 2 });
  await ctx.cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: 'w', code: 'KeyW', windowsVirtualKeyCode: 87, modifiers: 2 });
  await ctx.until(`!document.querySelector('.cm-content')`);
  const reopened = await ctx.tool('notes_open', scope);
  ctx.check('close and reopen establishes a fresh session over persisted revision', reopened.sessionId !== opened.sessionId && reopened.revision === 2 && reopened.localVersion === 0);
  ctx.check('reopened draft equals persisted source', (await ctx.tool('notes_read', { ...scope, source: 'draft' })).data.source === source.replace('MCP', 'SDK'));
  ctx.raw = minimalClient(ctx.config);
  ctx.check('independent minimal client gets explicit modern-lifecycle fallback', (await ctx.raw.request('server/discover', {})).error?.code === -32601);
  const negotiated = await ctx.raw.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'independent-minimal', version: '1' } });
  ctx.check('independent minimal client negotiates the pinned version', negotiated.result?.protocolVersion === '2025-06-18');
  ctx.raw.notify('notifications/initialized');
  const rawTool = async (name, args) => {
    const m = await ctx.raw.request('tools/call', { name, arguments: args });
    if (!m.result?.structuredContent) throw Error('minimal call did not return structured result');
    return m.result.structuredContent;
  };
  ctx.check('second external process begins without inherited authorization', (await rawTool('notes_list', { projectId: null })).error?.code === 'permission_denied');
  await ctx.click('AI 与外部连接');
  await ctx.evaluate(`{for(const text of ['可创建、打开、局部编辑和保存','允许读取当前未保存草稿']){const e=[...document.querySelectorAll('label')].find(e=>e.textContent.includes(text))?.querySelector('input');if(e&&!e.checked)e.click();}}`);
  await ctx.evaluate(`[...document.querySelectorAll('button')].filter(e=>e.textContent.trim()==='授权此连接').at(-1).click()`);
  await ctx.click('关闭面板');
  const concurrent = { ...scope, sessionId: reopened.sessionId, expectedRevision: 2, localVersion: 0, patches: [{ from: 2, to: 5, expected: 'SDK', insert: 'DUO' }] };
  ctx.check('first client changes the shared session', (await ctx.tool('notes_patch', { ...concurrent, operationId: crypto.randomUUID() })).state === 'draft_applied');
  ctx.check('second client stale snapshot conflicts without relocating', (await rawTool('notes_patch', { ...concurrent, operationId: crypto.randomUUID() })).state === 'conflict');
  ctx.check('first client can commit original new snapshot', (await ctx.tool('notes_save', { ...scope, sessionId: reopened.sessionId, expectedRevision: 2, localVersion: 1, operationId: crypto.randomUUID() })).state === 'committed');
  ctx.check('second client reads the committed shared result', (await rawTool('notes_read', { ...scope, source: 'saved' })).data.source === source.replace('MCP', 'DUO'));
  // A legacy record is a test fixture only. Formal external APIs never expose SQL or create a second writer.
  const legacyId = crypto.randomUUID(), legacy = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Synthetic legacy', marks: [{ type: 'bold' }] }] }] };
  const legacyRequest = { kind: 'create', id: legacyId, projectId: null, title: 'Synthetic legacy fixture', content: JSON.stringify(legacy), text: 'Synthetic legacy' };
  await ctx.invoke('plugin:sql|execute', { db: 'sqlite:mosaicmind.db', query: 'INSERT INTO note_commit_envelopes(operation_id,request_json) VALUES($1,$2)', values: [legacyId, JSON.stringify(legacyRequest)] });
  const legacyOpen = await ctx.tool('notes_open', { projectId: null, noteId: legacyId }), copyOperation = crypto.randomUUID();
  const copyArgs = { projectId: null, noteId: legacyId, sessionId: legacyOpen.sessionId, localVersion: legacyOpen.localVersion, expectedRevision: legacyOpen.revision, operationId: copyOperation };
  ctx.check('lossy-copy request returns awaiting_user without a write', (await ctx.tool('notes_markdown_copy', copyArgs)).state === 'awaiting_user');
  ctx.check('model cannot supply confirmation', (await ctx.tool('notes_markdown_copy', { ...copyArgs, confirmed: true })).error?.code === 'invalid_arguments');
  await ctx.click('AI 与外部连接'); await ctx.click('确认有损转换并继续原操作');
  let copied;
  for (let i = 0; i < 100; i++) { copied = await ctx.tool('operations_get', { projectId: null, operationId: copyOperation }); if (['committed','failed','cancelled','conflict','unknown'].includes(copied.state)) break; await ctx.wait(30); }
  ctx.check('trusted UI continues original operation to a committed new object', copied.state === 'committed' && copied.noteId === copyOperation);
  const original = await ctx.invoke('plugin:sql|select', { db: 'sqlite:mosaicmind.db', query: 'SELECT content_json,revision FROM notes WHERE id=$1', values: [legacyId] });
  ctx.check('lossy-copy original legacy bytes and revision remain intact', original[0].content_json === JSON.stringify(legacy) && original[0].revision === 1);
  ctx.check('copy is a real Markdown document', (await ctx.tool('notes_read', { projectId: null, noteId: copied.noteId, source: 'saved' })).data.source.includes('Synthetic legacy'));
  // Real notifications travel through the same external pipe while the async read/admission is in flight.
  const heldQuery = ctx.raw.request('tools/call', { name: 'notes_list', arguments: { projectId: null, query: 'CANCEL_SYNTHETIC' } });
  ctx.raw.notify('notifications/cancelled', { requestId: heldQuery.requestId, reason: 'synthetic cancellation' });
  const cancelledId = crypto.randomUUID();
  const queuedCreate = ctx.raw.request('tools/call', { name: 'notes_create', arguments: { projectId: null, operationId: cancelledId, title: 'cancelled synthetic', source: '' } });
  ctx.raw.notify('notifications/cancelled', { requestId: queuedCreate.requestId });
  ctx.check('real external cancelled notification reaches a running read', (await heldQuery).result.structuredContent.state==='cancelled');
  ctx.check('real external cancellation prevents a queued write', (await queuedCreate).result.structuredContent.state==='cancelled');
  ctx.check('cancelled queued write has no physical note', !(await ctx.invoke('plugin:sql|select', { db:'sqlite:mosaicmind.db', query:'SELECT id FROM notes WHERE id=$1',values:[cancelledId]})).length);
  ctx.save('mcp-persistent-intents', { ...ctx.read('mcp-persistent-intents'), copyOperation });
  ctx.check('persistent task list contains original operations', (await ctx.tool('operations_list', { projectId: null })).data.operations.some(r => r.operationId === operationId));
  ctx.save('mcp-minimal-client', { transcript: ctx.raw.transcript, stderr: ctx.raw.stderr() });
  await ctx.raw.close(); ctx.raw = null;
  // Reconnect the independent process; neither self-reported name nor original operationId inherits authority.
  ctx.raw = minimalClient(ctx.config);
  await ctx.raw.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'independent-minimal', version: '1' } }); ctx.raw.notify('notifications/initialized');
  const reconnectTool = async (name, args) => (await ctx.raw.request('tools/call', { name, arguments: args })).result.structuredContent;
  ctx.check('reconnection cannot query old task without authorization', (await reconnectTool('operations_get', { projectId: null, operationId })).error?.code === 'permission_denied');
  await ctx.evaluate(`{const e=[...document.querySelectorAll('label')].find(e=>e.textContent.startsWith('恢复主体')).querySelector('select');e.value=${JSON.stringify(principalId)};e.dispatchEvent(new Event('change',{bubbles:true}));}`);
  await ctx.evaluate(`[...document.querySelectorAll('button')].filter(e=>e.textContent.trim()==='授权此连接').at(-1).click()`);
  ctx.check('explicit trusted reauthorization restores original receipt across connections', (await reconnectTool('operations_get', { projectId: null, operationId })).correlationId === created.correlationId);
  await ctx.raw.close(); ctx.raw = null;
  const hostResults = [];
  await verifyHosts(ctx, legacyId, hostResults);
  ctx.save('mcp-host-results', hostResults);
  if (!await ctx.evaluate(`!!(${ctx.button('关闭面板')})`)) await ctx.click('AI 与外部连接');
  await ctx.click('撤销授权');
  ctx.check('revocation prevents cached result disclosure', (await ctx.tool('notes_create', { projectId: null, operationId, title: 'MCP synthetic', source })).error?.code === 'permission_denied');
  // Leave a real fixed confirmation for normal restart and the approved-before-commit crash phase.
  const pendingOperation = crypto.randomUUID();
  // The original SDK connection was deliberately revoked above; explicitly reauthorise the same subject.
  await ctx.evaluate(`{for(const text of ['可创建、打开、局部编辑和保存','允许读取当前未保存草稿']){const e=[...document.querySelectorAll('label')].find(e=>e.textContent.includes(text))?.querySelector('input');if(e&&!e.checked)e.click();}}`);
  await ctx.evaluate(`{const e=[...document.querySelectorAll('label')].find(e=>e.textContent.startsWith('恢复主体')).querySelector('select');e.value=${JSON.stringify(principalId)};e.dispatchEvent(new Event('change',{bubbles:true}));}`);
  await ctx.click('授权此连接');
  await ctx.click('关闭面板');
  const currentLegacy = await ctx.tool('notes_open', { projectId: null, noteId: legacyId });
  const awaiting = await ctx.tool('notes_markdown_copy', { projectId: null, noteId: legacyId, operationId: pendingOperation, sessionId: currentLegacy.sessionId, localVersion: currentLegacy.localVersion, expectedRevision: currentLegacy.revision });
  ctx.check('real pending fixed conversion is retained for the restart matrix', awaiting.state==='awaiting_user');
  ctx.save('mcp-persistent-intents', {...ctx.read('mcp-persistent-intents'),pendingOperation,legacyId});
  await ctx.click('AI 与外部连接');
  await ctx.until(`!!document.querySelector('section[aria-label="待确认操作"]')`);
  await ctx.evaluate(`document.querySelector('section[aria-label="待确认操作"]').scrollIntoView({block:'center'})`);
  const screenshot = await ctx.cdp('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(ctx.out,'pending-confirmation.png'),Buffer.from(screenshot.data,'base64'));
  await ctx.click('停止连接并撤销授权');
  ctx.save('mcp-stderr', { stderr: ctx.stderr });
  await ctx.click('关闭面板');
  ctx.save('mcp-summary', { passed: ctx.checks.filter(c=>c.passed).length, failed: ctx.checks.filter(c=>!c.passed).length, unverifiedHosts: hostResults.filter(h=>!h.passed).length, limitations: ['Host-specific results are recorded separately; no model turn or real credential used', 'UI consent automated on synthetic data; not a human usability or screen-reader test', 'Stage 1 not fully accepted; see host-results and current verification report'] });
  if (hostResults.some(h => !h.passed)) throw Error('Required real host verification incomplete; inspect mcp-host-results.json');

}
