import assert from 'node:assert/strict';
import { Client } from '../tooling/mcp/node_modules/@modelcontextprotocol/sdk/dist/esm/client/index.js';
import { StdioClientTransport } from '../tooling/mcp/node_modules/@modelcontextprotocol/sdk/dist/esm/client/stdio.js';
import { waitForSavedMarkdown } from './wait-for-saved-markdown.mjs';

export async function checkVideoCoverSdk({ page, manifest, noteId, check, plain, covered }) {
  const button = name => page.getByRole('button', { name, exact: true });
  const connection = page.getByRole('dialog', { name: 'AI 与外部连接' });
  await button('AI 与外部连接').click();
  if (await button('启用本地 MCP 连接').count()) await button('启用本地 MCP 连接').click();
  const config = JSON.parse(await page.getByRole('textbox', { name: '通用 stdio 配置（本次实例有效）' }).inputValue());
  assert.equal(config.command.toLowerCase(), manifest.executable.toLowerCase());
  assert.equal(config.args[0], '--mcp-stdio');
  const queryTool = 'markdown_video_covers_v1', setTool = 'markdown_video_cover_set_v1';
  const client = new Client({ name: 'Synthetic video cover SDK', version: '1' });
  try {
    await client.connect(new StdioClientTransport({ ...config, stderr: 'pipe' }));
    const { tools } = await client.listTools();
    check('Isolated SDK discovers both independent video cover tools', [queryTool, setTool].every(name => tools.some(tool => tool.name === name)));
    const call = async (name, args) => (await client.callTool({ name, arguments: args })).structuredContent;
    const queryArgs = { projectId: null, noteId, sessionId: crypto.randomUUID(), localVersion: 0, expectedRevision: 1 };
    const denied = await call(queryTool, queryArgs);
    check('Ungranted SDK sees no video or cover candidates', denied.result.error.code === 'permission_denied' && !denied.videos.length && !denied.images.length);
    await page.getByRole('checkbox', { name: '可创建、打开、局部编辑和保存', exact: true }).check();
    await page.getByRole('checkbox', { name: '允许读取当前未保存草稿（独立授权）', exact: true }).check();
    await button('授权此连接').click(); await connection.press('Escape');
    async function current() {
      const state = await call('notes_state', { projectId: null, noteId });
      assert.equal(state.state, 'queried');
      const fixed = { projectId: null, noteId, sessionId: state.sessionId, localVersion: state.localVersion, expectedRevision: state.revision };
      const catalog = await call(queryTool, fixed);
      return { fixed, catalog };
    }
    const { fixed, catalog } = await current();
    const { videoFrom, posterId } = catalog.videos[0];
    check('SDK queries the same selected native cover the editor displays', catalog.videos.length === 1 && catalog.images.length === 1 && catalog.images[0].resourceId === posterId);
    const remove = { ...fixed, operationId: crypto.randomUUID(), plan: { source: covered, videoFrom, posterId: null } };
    check('SDK removes the cover from the same active editor', (await call(setTool, remove)).state === 'draft_applied');
    await button('设置视频封面').waitFor();
    await waitForSavedMarkdown(page, plain);
    const next = await current();
    const restore = { ...next.fixed, operationId: crypto.randomUUID(), plan: { source: plain, videoFrom, posterId } };
    const receipt = await call(setTool, restore);
    check('SDK reapplies the authorized native PNG without loading the video', receipt.state === 'draft_applied' && await page.locator('video').count() === 0);
    assert.deepEqual(await call(setTool, restore), receipt);
    check('SDK retry returns its original receipt and fresh stale ID conflicts', (await call(setTool, { ...restore, operationId: crypto.randomUUID() })).state === 'conflict');
    await button('更换视频封面').waitFor();
    await waitForSavedMarkdown(page, covered);
  } finally { await client.close(); }
}

export async function openVideoCoverNoteWithSdk(page, manifest, noteId) {
  const button = name => page.getByRole('button', { name, exact: true });
  const connection = page.getByRole('dialog', { name: 'AI 与外部连接' });
  await button('AI 与外部连接').click();
  if (await button('启用本地 MCP 连接').count()) await button('启用本地 MCP 连接').click();
  const config = JSON.parse(await page.getByRole('textbox', { name: '通用 stdio 配置（本次实例有效）' }).inputValue());
  assert.equal(config.command.toLowerCase(), manifest.executable.toLowerCase());
  assert.equal(config.args[0], '--mcp-stdio');
  const client = new Client({ name: 'Synthetic restored video cover SDK', version: '1' });
  try {
    await client.connect(new StdioClientTransport({ ...config, stderr: 'pipe' }));
    await page.getByRole('checkbox', { name: '可创建、打开、局部编辑和保存', exact: true }).check();
    await button('授权此连接').click(); await connection.press('Escape');
    const result = (await client.callTool({ name: 'notes_open', arguments: { noteId, projectId: null } })).structuredContent;
    assert.equal(result?.state, 'queried', JSON.stringify(result));
  } finally { await client.close(); }
}
