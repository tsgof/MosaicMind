// Independent NDJSON client for protocol verification, with no MCP SDK dependency.
import { spawn } from 'node:child_process';
export function minimalClient(config, timeoutMs = 10000, transcriptLimit = Infinity) {
  const child = spawn(config.command, config.args, { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
  const calls = new Map(), transcript = [];
  let buffer = '', sequence = 0, stderr = '', exited = false;
  child.stdout.setEncoding('utf8');
  child.stderr.on('data', b => { stderr += b; });
  child.stdout.on('data', bytes => {
    buffer += bytes.toString('utf8');
    while (buffer.includes('\n')) {
      const index = buffer.indexOf('\n'), line = buffer.slice(0, index); buffer = buffer.slice(index + 1);
      try {
        const message = JSON.parse(line); transcript.push(message);
        if (transcript.length > transcriptLimit) transcript.splice(0, transcript.length - transcriptLimit);
        if (message.jsonrpc !== '2.0') throw Error('stdout contains non-protocol data');
        const p = calls.get(message.id); if (p) { calls.delete(message.id); clearTimeout(p.timer); p.resolve(message); }
      } catch (error) { for (const p of calls.values()) { clearTimeout(p.timer); p.reject(error); } calls.clear(); }
    }
  });
  child.on('exit', () => { exited = true; for (const p of calls.values()) { clearTimeout(p.timer); p.reject(Error('bridge exited')); } calls.clear(); });
  child.stdin.on('error', () => { for (const p of calls.values()) { clearTimeout(p.timer); p.reject(Error('bridge exited')); } calls.clear(); });
  const send = m => child.stdin.write(JSON.stringify(m) + '\n');
  const request = (method, params) => {
    const id = ++sequence;
    return Object.assign(new Promise((resolve, reject) => {
      if (exited) { reject(Error('bridge exited')); return; }
      const timer = setTimeout(() => { calls.delete(id); reject(Error('minimal client timeout')); }, timeoutMs);
      calls.set(id, { resolve, reject, timer }); send({ jsonrpc: '2.0', id, method, ...(params === undefined ? {} : { params }) });
    }), { requestId: id });
  };
  return { request, notify: (method, params) => send({ jsonrpc: '2.0', method, ...(params === undefined ? {} : { params }) }),
    pauseOutput: () => child.stdout.pause(),
    writeBytes: bytes => child.stdin.write(bytes),
    transcript, stderr: () => stderr, pid: () => child.pid, hasExited: () => exited,
    async close() {
      if (child.exitCode === null) { child.stdin.end(); await new Promise((resolve, reject) => { const timer = setTimeout(() => reject(Error('bridge did not exit on stdin EOF')), 5000); child.once('exit', () => { clearTimeout(timer); resolve(); }); }); }
      child.stdin.destroy(); child.stdout.destroy(); child.stderr.destroy();
    },
  };
}
