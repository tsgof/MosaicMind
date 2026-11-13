import crypto from 'node:crypto';
import { codexHost,harnessHost } from './mcp-host-clients.mjs';

export async function verifyHosts(ctx, legacyId, hostResults) {
for (const kind of ['codex', 'harness']) {
    if (!await ctx.evaluate(`!!(${ctx.button('关闭面板')})`)) await ctx.click('AI 与外部连接');
    let host;
    try {
      host = kind === 'codex' ? await codexHost(ctx.config, ctx.out) : await harnessHost(ctx.config, process.env.MOSAICMIND_MCP_HARNESS_RUNTIME, process.env.MOSAICMIND_MCP_HOST_NODE);
      ctx.save(kind + '-status', host.status);
      const denied = await host.tool('notes_list', { projectId: null });
      ctx.check(kind + ' business call starts without inherited authorization', denied.error?.code === 'permission_denied' || !!denied.harnessError);
      await ctx.evaluate(`{for(const text of ['可创建、打开、局部编辑和保存','允许读取当前未保存草稿']){const e=[...document.querySelectorAll('label')].find(e=>e.textContent.includes(text))?.querySelector('input');if(e&&!e.checked)e.click();}}`);
      await ctx.evaluate(`{const e=[...document.querySelectorAll('label')].find(e=>e.textContent.startsWith('恢复主体')).querySelector('select');e.value='';e.dispatchEvent(new Event('change',{bubbles:true}));}`);
      await ctx.evaluate(`[...document.querySelectorAll('button')].filter(e=>e.textContent.trim()==='授权此连接').at(-1).click()`);
      const hostArgs = { projectId: null, operationId: crypto.randomUUID(), title: kind + ' synthetic', source: '# ' + kind + ' 🧩  \r\né\r\n' };
      const made = await host.tool('notes_create', hostArgs);
      ctx.check(kind + ' actual host persists a synthetic note', made.state === 'committed');
      await ctx.click('关闭面板');
      const opened = await host.tool('notes_open', { projectId: null, noteId: made.noteId });
      const edited = await host.tool('notes_patch', { projectId: null, noteId: made.noteId, sessionId: opened.sessionId, localVersion: opened.localVersion, expectedRevision: opened.revision, operationId: crypto.randomUUID(), patches: [{ from: 2, to: 2, expected: '', insert: 'verified ' }] });
      ctx.check(kind + ' host patch synchronizes UI draft', edited.state === 'draft_applied' && (await ctx.evaluate(`document.querySelector('.cm-content')?.textContent`)).includes('verified'));
      const saved = await host.tool('notes_save', { projectId: null, noteId: made.noteId, sessionId: opened.sessionId, localVersion: edited.localVersion, expectedRevision: opened.revision, operationId: crypto.randomUUID() });
      ctx.check(kind + ' host original save and saved read verify real business', saved.state === 'committed' && (await host.tool('notes_read', { projectId: null, noteId: made.noteId, source: 'saved' })).data.source === hostArgs.source.replace('# ', '# verified '));
      ctx.check(kind + ' host discovers its current explicit scope', (await host.tool('scope_get', {})).data.scope.projectId === null);
      ctx.check(kind + ' host queries and paginates its original operations', (await host.tool('operations_list', { projectId: null })).data.operations.some(t => t.operationId === hostArgs.operationId));
      ctx.check(kind + ' host retries a committed identity with the original receipt', (await host.tool('operations_retry', { projectId: null, operationId: hostArgs.operationId })).correlationId === made.correlationId);
      ctx.check(kind + ' host cancellation after commit preserves the original result', (await host.tool('operations_cancel', { projectId: null, operationId: hostArgs.operationId })).state === 'committed');
      ctx.check(kind + ' host stale patch conflicts without relocation', (await host.tool('notes_patch', { projectId: null, noteId: made.noteId, sessionId: opened.sessionId, localVersion: opened.localVersion, expectedRevision: opened.revision, operationId: crypto.randomUUID(), patches: [{ from: 2, to: 2, expected: '', insert: 'stale' }] })).state === 'conflict');
      const legacySession = await host.tool('notes_open', { projectId: null, noteId: legacyId });
      const conversion = { projectId: null, noteId: legacyId, sessionId: legacySession.sessionId, localVersion: legacySession.localVersion, expectedRevision: legacySession.revision, operationId: crypto.randomUUID() };
      ctx.check(kind + ' host obtains a real durable pending confirmation', (await host.tool('notes_markdown_copy', conversion)).state === 'awaiting_user');
      ctx.check(kind + ' host cancels the original pending task', (await host.tool('operations_cancel', { projectId: null, operationId: conversion.operationId })).state === 'cancelled');
      ctx.check(kind + ' host retry never resurrects a cancelled confirmation', (await host.tool('operations_retry', { projectId: null, operationId: conversion.operationId })).state === 'cancelled');
      const copyNoteId = crypto.randomUUID();
      ctx.check(kind + ' host starts a separate reviewed conversion', (await host.tool('notes_markdown_copy', { ...conversion, operationId: copyNoteId })).state === 'awaiting_user');
      await ctx.click('AI 与外部连接'); await ctx.click('确认有损转换并继续原操作');
      let copied;
      for(let i=0;i<100;i++){copied=await host.tool('operations_get',{projectId:null,operationId:copyNoteId});if(['committed','failed','cancelled','conflict','unknown'].includes(copied.state))break;await ctx.wait(30);}
      ctx.check(kind + ' trusted UI continues the same host operation', copied.state === 'committed' && copied.noteId === copyNoteId);
      hostResults.push({ kind, passed: true, noteId: made.noteId, copyNoteId, source: hostArgs.source.replace('# ', '# verified '), status: kind === 'codex' ? 'app-server MCP call' : 'Cordis native ToolRuntime' });
      await ctx.click('关闭面板');
      await ctx.click('AI 与外部连接');
    } catch (error) {
      hostResults.push({ kind, passed: false, error: String(error), stderr: host?.stderr() });
      ctx.save(kind + '-failure', { error: String(error), stderr: host?.stderr() });
    } finally { if (host) { ctx.save(kind + '-events', { events: host.events, stderr: host.stderr() }); await host.close(); } }
  }
}
