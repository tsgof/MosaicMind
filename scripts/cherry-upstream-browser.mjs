import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { spawn, execFileSync } from 'node:child_process';
// Baseline only: the pinned published browser library and synthetic fixtures,
// no MosaicMind database, app process, or system clipboard.
export async function runCherryUpstream({ feature, fixture, init = {}, exercise, withBrowser, tarball = process.argv[2] }) {
  assert.match(feature, /^[a-z][a-z0-9-]*$/);
  assert.ok(tarball, 'Pass the cherry-markdown-0.11.13.tgz from npm pack.');
  assert.equal(
    createHash('sha512').update(fs.readFileSync(tarball)).digest('base64'),
    'LeC5boaZhqoMXwiAaL+t8WTta+kSWa5hmCWJLhb6GIhM4hW+rOuUOQ55mK74D6t+OM6yOJAGzi2FejPTOAAt8Q==',
    'Expected the exact npm artifact for commit 3a5868d51ce28634cafbf4259e4ff6e3eb36fb57.',
  );
  const runtime = process.env.MOSAICMIND_BROWSER_NODE_MODULES ?? 'docs/audit/cherry-browser-tools/node_modules';
  const { chromium } = createRequire(path.resolve(runtime, '__cherry_browser__.cjs'))('playwright');
  const out = path.resolve(`docs/audit/cherry-${feature}-upstream-${Date.now()}`);
  fs.mkdirSync(out, { recursive: true });
  execFileSync('tar', ['-xzf', path.resolve(tarball), '-C', out], { windowsHide: true });
  const scriptLiteral = (value) => JSON.stringify(value).replaceAll('<', '\\u003c');
  fs.writeFileSync(
    path.join(out, 'index.html'),
    `<!doctype html>
<html lang="zh-CN"><meta charset="utf-8"><title>Isolated Cherry 0.11.13</title>
<link rel="icon" href="data:,"><link rel="stylesheet" href="./package/dist/cherry-markdown.min.css">
<style>html,body{height:100%;margin:0}#cherry{height:100%}</style>
<div id="cherry"></div><script src="./package/dist/cherry-markdown.js"></script><script>
window.fixture = ${scriptLiteral(fixture)};
const params = new URLSearchParams(location.search);
window.cherry = new Cherry({...${scriptLiteral(init)},id:'cherry',value:fixture,locale:'zh_CN',
  editor:{...${scriptLiteral(init.editor ?? {})},defaultModel:params.get('mode') || 'edit&preview',convertWhenPaste:true},
  themeSettings:{mainTheme:params.get('theme') || 'light'}});
</script></html>`,
  );
  const server = createServer((req, res) => {
    const urlPath = new URL(req.url, 'http://localhost').pathname;
    const pathname = path.resolve(out, '.' + urlPath);
    const dist = path.join(out, 'package', 'dist');
    if (
      (pathname !== path.join(out, 'index.html') && !pathname.startsWith(dist + path.sep)) ||
      !fs.existsSync(pathname) ||
      !fs.statSync(pathname).isFile()
    ) {
      res.writeHead(404).end();
      return;
    }
    res.setHeader(
      'Content-Type',
      {
        '.html': 'text/html; charset=utf-8',
        '.js': 'text/javascript',
        '.css': 'text/css',
        '.woff2': 'font/woff2',
        '.woff': 'font/woff',
        '.ttf': 'font/ttf',
      }[path.extname(pathname)] ?? 'application/octet-stream',
    );
    fs.createReadStream(pathname).pipe(res);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = `http://127.0.0.1:${server.address().port}/index.html`;
  if (withBrowser) {
    const observations = [];
    try {
      await withBrowser({ out, address }, context => exercise({ ...context, observations }));
      return { out, observations };
    } finally {
      fs.writeFileSync(path.join(out, 'observations.json'), JSON.stringify({ address, observations }, null, 2));
      await new Promise(resolve => server.close(resolve));
    }
  }
  const executable = process.env.MOSAICMIND_EDGE ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
  const profile = path.join(out, `edge-${feature}-${Date.now()}`);
  const child = spawn(
    executable,
    [
      '--headless=new',
      '--disable-gpu',
      '--disable-extensions',
      '--no-first-run',
      '--no-default-browser-check',
      '--remote-debugging-port=0',
      '--user-data-dir=' + profile,
      'about:blank',
    ],
    { windowsHide: true, stdio: 'ignore' },
  );
  const identity = () =>
    JSON.parse(
      execFileSync(
        'powershell',
        [
          '-NoProfile',
          '-Command',
          `Get-CimInstance Win32_Process -Filter "ProcessId = ${child.pid}" | Select-Object ProcessId,ExecutablePath,CreationDate,CommandLine | ConvertTo-Json`,
        ],
        { encoding: 'utf8' },
      ),
    );
  const activePort = path.join(profile, 'DevToolsActivePort');
  let browser, page, processInfo;
  const observations = [],
    errors = [];
  try {
    processInfo = identity();
    assert.equal(processInfo?.ProcessId, child.pid);
    assert.equal(path.normalize(processInfo.ExecutablePath).toLowerCase(), path.normalize(executable).toLowerCase());
    assert.ok(processInfo.CommandLine.includes(profile) && processInfo.CreationDate);
    fs.writeFileSync(path.join(out, 'browser-identity.json'), JSON.stringify(processInfo, null, 2));
    for (let i = 0; i < 150 && !fs.existsSync(activePort); i++)
      await new Promise((resolve) => setTimeout(resolve, 100));
    assert.ok(fs.existsSync(activePort), 'The isolated Edge profile did not provide a debug port.');
    browser = await chromium.connectOverCDP(
      'http://127.0.0.1:' + fs.readFileSync(activePort, 'utf8').split(/\r?\n/)[0],
    );
    page = browser.contexts()[0].pages()[0];
    page.setDefaultTimeout(8000);
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    const origin = new URL(address).origin;
    await page.route('**/*', (route) =>
      new URL(route.request().url()).origin === origin ? route.continue() : route.abort(),
    );
    const screenshot = (name) => page.screenshot({ path: path.join(out, name + '.png') });
    await exercise({ page, address, observations, screenshot, out });
    assert.deepEqual(errors, []);
  } catch (error) {
    errors.push(error.stack ?? String(error));
    if (page) await page.screenshot({ path: path.join(out, 'failure.png') }).catch(() => {});
    throw error;
  } finally {
    fs.writeFileSync(path.join(out, 'observations.json'), JSON.stringify({ address, observations, errors }, null, 2));
    try {
      const current = identity();
      if (
        processInfo &&
        current?.ProcessId === processInfo.ProcessId &&
        current.ExecutablePath === processInfo.ExecutablePath &&
        current.CreationDate === processInfo.CreationDate &&
        current.CommandLine.includes(profile)
      ) {
        if (browser && page) {
          const session = await browser.contexts()[0].newCDPSession(page);
          await session.send('Browser.close').catch(() => {});
        } else child.kill();
      }
    } finally {
      await browser?.close().catch(() => {});
      await new Promise((resolve) => server.close(resolve));
    }
  }
  return { out, observations };
}
