import fs from 'node:fs';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';

function jsonProcess(command, args, options = {}) {
  const child = spawn(command, args, { ...options, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
  let sequence = 0, buffer = '', stderr = '';
  child.stdout.setEncoding('utf8'); child.stderr.setEncoding('utf8');
  const pending = new Map(), events = [];
  child.stderr.on('data', b => { stderr += b; });
  child.on('error', e => { for (const p of pending.values()) { clearTimeout(p.timer); p.reject(e); } pending.clear(); });
  child.on('exit', code => { for (const p of pending.values()) { clearTimeout(p.timer); p.reject(Error(`host exited ${code}: ${stderr.slice(-2000)}`)); } pending.clear(); });
  child.stdout.on('data', bytes => {
    buffer += bytes;
    while (buffer.includes('\n')) {
      const i = buffer.indexOf('\n'), line = buffer.slice(0, i); buffer = buffer.slice(i + 1);
      try {
        const m = JSON.parse(line); events.push(m);
        const p = pending.get(m.id); if (p) { clearTimeout(p.timer); pending.delete(m.id); m.error ? p.reject(Error(JSON.stringify(m.error))) : p.resolve(m.result); }
      } catch { /* Non-protocol log is a host diagnostic, never accepted as a result. */ }
    }
  });
  const send = m => child.stdin.write(JSON.stringify(m) + '\n');
  return {
    events, pid: child.pid, stderr: () => stderr,
    notify: method => send({ jsonrpc: '2.0', method }),
    request: (method, params) => new Promise((resolve, reject) => {
      const id = ++sequence, timer = setTimeout(() => { pending.delete(id); reject(Error(`host timeout ${method}: ${stderr.slice(-2000)}`)); }, 45000);
      pending.set(id, { resolve, reject, timer }); send({ jsonrpc: '2.0', id, method, params });
    }),
    async close() {
      if (child.exitCode === null) {
        child.stdin.end();
        await new Promise((resolve, reject) => { const timer = setTimeout(() => reject(Error('Host did not exit on EOF; no force termination attempted')), 10000); child.once('exit', () => { clearTimeout(timer); resolve(); }); });
      }
      // A host descendant may retain inherited diagnostic handles after the host has exited.
      // Close only this verifier's owned streams; no process termination or business cancellation.
      child.stdin.destroy(); child.stdout.destroy(); child.stderr.destroy();
    },
  };
}

export async function codexHost(config, out) {
  const home = path.resolve(out, 'isolated-codex-profile'); fs.mkdirSync(home);
  // Child-only profile and scrubbed environment: never modifies the active Codex configuration.
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/TOKEN|SECRET|API_KEY|AUTH|CODEX|OPENAI/i.test(k)));
  env.CODEX_HOME = home;
  const binary = execFileSync('powershell', ['-NoProfile', '-Command', '(Get-Command codex.exe).Source'], { encoding: 'utf8' }).trim();
  execFileSync(binary, ['mcp', 'add', 'mosaicmind', '--', config.command, ...config.args], { env, windowsHide: true });
  const host = jsonProcess(binary, ['app-server', '--stdio'], { env, cwd: home });
  try {
    await host.request('initialize', { clientInfo: { name: 'MosaicMind-isolated-probe', version: '1' }, capabilities: { experimentalApi: true } }); host.notify('initialized');
    const started = await host.request('thread/start', { cwd: home, ephemeral: true, approvalPolicy: 'never', sandbox: 'read-only' });
    const threadId = started.thread.id;
    const status = await host.request('mcpServerStatus/list', { threadId, serverName: 'mosaicmind' });
    return { ...host, status, tool: async (tool, args) => (await host.request('mcpServer/tool/call', { threadId, server: 'mosaicmind', tool, arguments: args })).structuredContent };
  } catch (e) { await host.close().catch(() => {}); throw e; }
}

export async function harnessHost(config, runtime, node, reconnect = { enabled: false }) {
  const host = jsonProcess(node, [path.resolve('scripts/mcp-host-probe.mjs'), path.resolve(runtime)]);
  try {
    const status = await host.request('start', { ...config, reconnect });
    return { ...host, status, tool: async (name, args) => {
      const result = await host.request(name, args);
      const content = result.value?.structuredContent;
      // Errors are preserved by Harness as tool failures with the original text diagnostic.
      if (content) return content;
      if (result.isError && typeof result.error?.message === 'string') {
        try { const original = JSON.parse(result.error.message); if (original.version === 1) return original; } catch { /* Preserve non-application host errors below. */ }
      }
      for (const b of result.content ?? []) if (b.type === 'text') { try { const r = JSON.parse(b.text); if (r.version === 1) return r; } catch {} }
      return { harnessError: result };
    } };
  } catch (e) { await host.close().catch(() => {}); throw e; }
}
