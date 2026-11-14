// Production A/B runner: identical fixture, browser, viewport and operations.
// Run SVG before changing source, then native after simplification. No installs.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { spawn, execFileSync } from 'node:child_process';
import { build, preview } from 'vite';
import { writeVectorUIFixture } from './vector-ui-fixture.mjs';
import { measureConvergence, measureGraphConvergence } from './render-convergence-measure.mjs';
import { measureConvergenceUndo } from './render-convergence-undo.mjs';
import { verifyNativeRendering } from './render-native-browser.mjs';
import { verifyVectorGraph } from './vector-graph-browser.mjs';
import { verifyVectorFlow } from './vector-flow-browser.mjs';

const variant = process.argv[2];
assert.ok(['svg', 'native'].includes(variant));
const out = path.resolve(`docs/audit/render-convergence-${variant}`);
const resultName = process.argv.find(arg => arg.startsWith('--result-name='))?.slice('--result-name='.length);
if (resultName) assert.match(resultName, /^[a-z0-9-]+\.json$/);
fs.mkdirSync(out, { recursive: true });
writeVectorUIFixture(out);
const buildDir = path.join(out, 'build');
if (!process.argv.includes('--reuse-build')) {
  await build({ build: { outDir: buildDir, rolldownOptions: { input: path.join(out, 'index.html') } }, logLevel: 'error' });
}
const server = await preview({ build: { outDir: buildDir }, preview: { host: '127.0.0.1', port: 19883, strictPort: true } });
const require = createRequire(path.resolve('docs/audit/browser-runtime/node_modules/runtime.cjs'));
const { chromium } = require('playwright');
const exe = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const profile = path.join(out, 'profile-' + Date.now());
const child = spawn(exe, ['--headless=new', '--disable-gpu', '--disable-extensions', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank'], { windowsHide: true, stdio: 'ignore' });
const identity = () => JSON.parse(execFileSync('powershell', ['-NoProfile', '-Command', `Get-CimInstance Win32_Process -Filter "ProcessId = ${child.pid}" | Select-Object ProcessId,ExecutablePath,CreationDate,CommandLine | ConvertTo-Json`], { encoding: 'utf8' }));
let browser, original;
const errors = [], checks = [], data = { variant, operations: [], errors, checks };
const check = (name, value) => { checks.push({ name, passed: !!value }); assert.ok(value, name); };
try {
  original = identity();
  assert.equal(path.normalize(original.ExecutablePath).toLowerCase(), path.normalize(exe).toLowerCase());
  assert.ok(original.CreationDate && original.CommandLine.includes(profile));
  fs.writeFileSync(path.join(out, 'identity.json'), JSON.stringify(original, null, 2));
  const portFile = path.join(profile, 'DevToolsActivePort');
  for (let i = 0; i < 150 && !fs.existsSync(portFile); i++) await new Promise(r => setTimeout(r, 100));
  browser = await chromium.connectOverCDP('http://127.0.0.1:' + fs.readFileSync(portFile, 'utf8').split('\n')[0]);
  data.browser = browser.version();
  const page = await browser.contexts()[0].newPage();
  page.setDefaultTimeout(15000);
  page.setDefaultNavigationTimeout(60000);
  await page.setViewportSize({ width: 1440, height: 950 });
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  const started = performance.now();
  await page.goto('http://127.0.0.1:19883/' + path.relative(process.cwd(), path.join(out, 'index.html')).replaceAll('\\', '/'));
  await page.getByRole('button', { name: '设置', exact: true }).waitFor();
  data.coldNavigationMs = performance.now() - started;
  if (process.argv.includes('--undo-only')) {
    await measureConvergenceUndo(page, data, check);
  } else if (process.argv.includes('--functional-only')) {
    if (process.argv.includes('--graph-only')) await verifyVectorGraph(page, out, check);
    else if (process.argv.includes('--flow-only')) await verifyVectorFlow(page, out, check);
    else await verifyNativeRendering(page, out, check);
  } else if (process.argv.includes('--graphs-only')) {
    const prior = JSON.parse(fs.readFileSync(path.join(out, 'results.json')));
    data.operations = prior.operations;
    data.editorColdNavigationMs = prior.coldNavigationMs;
    data.longTasks = prior.longTasks; data.heapBytes = prior.heapBytes;
    checks.push(...prior.checks.filter(c => !c.name.startsWith('graph ')));
    await measureGraphConvergence(page, out, data, check);
  } else await measureConvergence(page, out, data, check);
  if (variant === 'native' && !process.argv.includes('--functional-only') && !process.argv.includes('--undo-only')) {
    for (const operation of data.operations) {
      check(`${operation.inputMode} ${operation.title}: retained 100k input gate 50ms`, operation.gates.input100k50ms);
      check(`${operation.inputMode} ${operation.title}: retained 1MiB open gate 2000ms`, operation.gates.open1m2000ms);
    }
    check('retained 200-entity camera response gate 50ms', data.graphs.find(g => g.entities === 200)?.p95 <= 50);
  }
  check('browser console has no errors', errors.length === 0);
} catch (error) {
  data.failure = String(error.stack);
  process.exitCode = 1;
} finally {
  fs.writeFileSync(path.join(out, resultName ?? (process.argv.includes('--undo-only') ? 'undo-results.json' : process.argv.includes('--functional-only') ? 'functional-results.json' : 'results.json')), JSON.stringify(data, null, 2));
  if (original) {
    const current = identity();
    assert.equal(current.ProcessId, original.ProcessId);
    assert.equal(current.ExecutablePath, original.ExecutablePath);
    assert.equal(current.CreationDate, original.CreationDate);
    assert.ok(current.CommandLine.includes(profile));
    await browser?.close();
    if (child.exitCode === null) {
      const remaining = identity();
      if (remaining?.ProcessId === original.ProcessId && remaining.ExecutablePath === original.ExecutablePath && remaining.CreationDate === original.CreationDate && remaining.CommandLine.includes(profile)) child.kill();
    }
  }
  await new Promise(resolve => server.httpServer.close(resolve));
}
console.log(JSON.stringify({ out, checks: checks.length, errors, failure: data.failure }));
