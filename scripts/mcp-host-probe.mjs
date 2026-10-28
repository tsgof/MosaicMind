// Verification host process only: real Cordis ToolRuntime + native executor + published MCP plugin.
// No LLM adapter, mock model, user profile or credential is loaded.
import { pathToFileURL } from 'node:url';
import readline from 'node:readline';
const [runtime] = process.argv.slice(2);
const load = name => import(pathToFileURL(`${runtime}/node_modules/@deepseek-ai/${name}/lib/index.js`).href);
const [{ Context }, { default: SystemPrompt }, { default: ToolRuntime }, executor, mcp] = await Promise.all([
  load('cordis'), load('dsh-system-prompt'), load('dsh-tools'), load('dsh-tool-executor-native'), load('dsh-mcp-client'),
]);
const ctx = new Context();
await ctx.plugin(SystemPrompt); await ctx.plugin(ToolRuntime); await ctx.plugin(executor);
const lines = readline.createInterface({ input: process.stdin });
for await (const line of lines) {
  const { id, method, params } = JSON.parse(line);
  try {
    let result;
    if (method === 'start') {
      await mcp.apply(ctx, { ...params, serverName: 'mosaicmind', transport: 'stdio', env: {}, cwd: process.cwd(), toolCallTimeoutMs: 15000, failOnStartupError: true, reconnect: params.reconnect ?? { enabled: false } });
      result = { tools: ctx.tools.schemas().map(t => t.name) };
    } else {
      const batch = await ctx.tools.execute({ calls: [{ type: 'tool-call', id: `synthetic-${id}`, name: `mcp__mosaicmind__${method}`, arguments: JSON.stringify(params) }], signal: new AbortController().signal });
      result = batch.results[0].result;
    }
    process.stdout.write(JSON.stringify({ id, result }) + '\n');
  } catch (e) { process.stdout.write(JSON.stringify({ id, error: String(e) }) + '\n'); }
}
await ctx.fiber.dispose();
