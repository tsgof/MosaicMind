// Called only after the PowerShell driver verifies EXE, PID, StartTime, profile and port owner.
const [port] = process.argv.slice(2);
if (!/^19822$/.test(port)) throw Error('Unexpected isolated reader port');
const version = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
const socket = new WebSocket(version.webSocketDebuggerUrl);
await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
await new Promise(resolve => {
  const timer = setTimeout(() => { socket.close(); resolve(); }, 10000);
  socket.onclose = () => { clearTimeout(timer); resolve(); };
  socket.send(JSON.stringify({ id: 1, method: 'Browser.close' }));
});
