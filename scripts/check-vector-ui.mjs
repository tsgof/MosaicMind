import { dateFixtureSource, verifyVectorDates } from './vector-date-browser.mjs';
import { documentFixtureSource, verifyVectorDocuments } from './vector-document-browser.mjs';
import { setupVectorEditor, verifyVectorEditor } from './vector-editor-browser.mjs';
import { vectorBaselinePlugins } from './vector-baseline-plugin.mjs';
import { persistentEditorFixtureSource } from './vector-editor-fixture.mjs';
import { verifyPersistentVectorEditors } from './vector-persistent-editors-browser.mjs';
import { verifyVectorTopics } from './vector-topic-browser.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { spawn, execFileSync, execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { build, preview } from 'vite';
import { formFixtureSource, verifyVectorForms, verifyVectorMapForms } from './vector-form-browser.mjs';
import { verifyVectorField, verifyScaledVectorField } from './vector-field-browser.mjs';

const out = process.env.MOSAICMIND_VECTOR_AUDIT ?? path.resolve('docs/audit/vector-ui-' + Date.now());
fs.mkdirSync(out, { recursive: true });
const require = createRequire(path.resolve(process.env.MOSAICMIND_BROWSER_NODE_MODULES ?? 'docs/audit/browser-runtime/node_modules', 'runtime.cjs'));
const { chromium } = require('playwright');
fs.writeFileSync(path.join(out, 'index.html'), '<!doctype html><html><head><meta charset="utf-8"><link rel="icon" href="data:,"></head><body><div id="root"></div><script type="module" src="./entry.tsx"></script></body></html>');
fs.writeFileSync(path.join(out, 'entry.tsx'), `
import React from 'react';
import { createRoot } from 'react-dom/client';
import { App } from '/src/App';
import { createWorkspaceStore } from '/src/state/workspace';
import { MemoryOrganization } from '/src/test/memoryOrganization';
import { markdownSettings } from '/src/editor/markdownSettings';
import { MindmapWorkspace } from '/src/mindmap/workspace';
import { MemoryMindmaps } from '/src/test/memoryMindmaps';
${formFixtureSource}
${dateFixtureSource}
${documentFixtureSource}
${persistentEditorFixtureSource}
class Repository extends MemoryOrganization {
 records = new Map();
 async list() { return [...this.records.values()]; }
 async get(id) { return structuredClone(this.records.get(id)); }
 async create(draft, id = crypto.randomUUID()) { const now = new Date().toISOString(); const note = {...draft, id, plainText: draft.content.source ?? '', excerpt: draft.content.source ?? '', createdAt: now, updatedAt: now, revision: 1, deletedAt: null}; this.records.set(id,note); return this.get(id); }
 async save(id,draft,revision) { const note=await this.get(id); if(note.revision!==revision) throw Error('conflict'); this.records.set(id,{...note,...draft,revision:revision+1}); return this.get(id); }
 async setDeleted(id,deleted,revision) { const note=await this.get(id); if(note.revision!==revision)throw Error('conflict');this.records.set(id,{...note,deletedAt:deleted?new Date().toISOString():null,revision:revision+1});return this.get(id); }
}
const store = createWorkspaceStore(new Repository());
localStorage.setItem('mosaicmind-theme','dark');
markdownSettings.setState({status:'saved',load:async()=>{},change:async patch=>{markdownSettings.setState(s=>({value:{...s.value,...patch}}));return {saved:true,error:null};}});
await store.getState().setProjectId(null);
const mindmaps = new MindmapWorkspace(new MemoryMindmaps());
window.vectorAcceptance = {store, mindmaps};
const shell=createRoot(document.getElementById('root'));shell.render(<App store={store} mindmaps={mindmaps}/>);
window.unmountVectorShell=()=>{store.getState().dispose();shell.unmount();};
`);
if (!process.env.MOSAICMIND_VECTOR_AUDIT) {
  const buildDirectory = path.join(out, 'build');
  await build({ plugins: vectorBaselinePlugins(process.argv), build: { outDir: buildDirectory, rolldownOptions: { input: path.join(out, 'index.html') } }, logLevel: 'error' });
  const server = await preview({ build: { outDir: buildDirectory }, preview: { host: '127.0.0.1', port: 19883, strictPort: true } });
  try {
    await new Promise((resolve, reject) => execFile(process.execPath, [fileURLToPath(import.meta.url), ...process.argv.slice(2)], { env: { ...process.env, MOSAICMIND_VECTOR_AUDIT: out }, timeout: 120000 }, (error, stdout, stderr) => { process.stdout.write(stdout); process.stderr.write(stderr); error ? reject(error) : resolve(); }));
  } finally { await new Promise(resolve => server.httpServer.close(resolve)); }
  process.exit(0);
}
const executable = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const profile = path.join(out, 'profile');
const child = spawn(executable, ['--headless=new', '--disable-gpu', '--disable-extensions', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank'], { windowsHide: true, stdio: 'ignore' });
const identity = () => JSON.parse(execFileSync('powershell', ['-NoProfile', '-Command', `Get-CimInstance Win32_Process -Filter "ProcessId = ${child.pid}" | Select-Object ProcessId,ExecutablePath,CreationDate,CommandLine | ConvertTo-Json`], { encoding: 'utf8' }));
const checks = [], errors = [];
const check = (name, value) => { checks.push({ name, passed: !!value }); assert.ok(value, name); };
let browser, original;
try {
  original = identity();
  console.info('vector browser: identity checked');
  assert.equal(path.normalize(original.ExecutablePath).toLowerCase(), path.normalize(executable).toLowerCase());
  assert.ok(original.CommandLine.includes(profile)); assert.ok(original.CreationDate);
  fs.writeFileSync(path.join(out, 'identity.json'), JSON.stringify(original, null, 2));
  const portFile = path.join(profile, 'DevToolsActivePort');
  for (let i = 0; i < 150 && !fs.existsSync(portFile); i++) await new Promise(resolve => setTimeout(resolve, 100));
  const endpoint = 'http://127.0.0.1:' + Number(fs.readFileSync(portFile, 'utf8').split('\n')[0]);
  console.info('vector browser: debugger ready');
  browser = await chromium.connectOverCDP(endpoint, { timeout: 15000 });
  console.info('vector browser: connected');
  const page = await browser.contexts()[0].newPage();
  console.info('vector browser: page created');
  page.setDefaultTimeout(15000);
  page.setDefaultNavigationTimeout(60000);
  await page.setViewportSize({ width: 1440, height: 950 });
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await page.goto('http://127.0.0.1:19883/' + path.relative(process.cwd(), path.join(out, 'index.html')).replaceAll('\\', '/'), { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: '设置', exact: true }).waitFor();
  if (process.argv.includes('--persistent-editors-only')) {
    await verifyPersistentVectorEditors(page,out,check,{baseline:process.argv.includes('--editor-baseline')});
  } else if (process.argv.includes('--documents-only')) {
    await verifyVectorDocuments(page, out, check);
  } else if (process.argv.includes('--editor-only')) {
    await setupVectorEditor(page, out, check);
  } else {
  await verifyVectorForms(page, out, check);
  check('five SVG panel surfaces', await page.locator('.vector-surface').count() === 5);
  check('navigation label uses SVG text', await page.getByRole('button', { name: '全部文档', exact: true }).locator('svg text').textContent() === '全部文档');
  check('SVG text has a real measurable glyph box', await page.locator('.nav-list .vector-text-paint text').first().evaluate(node => node.getBBox().width > 20));
  const navigation = page.locator('.nav-list > button').first();
  if (process.argv.includes('--negative-control')) await navigation.locator('.vector-text-paint').evaluate(node => { node.style.visibility = 'hidden'; });
  const painted = await navigation.screenshot({ animations: 'disabled' });
  await navigation.locator('.vector-text-paint').evaluate(node => { node.style.visibility = 'hidden'; });
  const unpainted = await navigation.screenshot({ animations: 'disabled' });
  check('SVG text changes visible pixels without HTML fallback', !painted.equals(unpainted));
  await navigation.locator('.vector-text-paint').evaluate(node => { node.style.visibility = ''; });
  await page.screenshot({ path: path.join(out, '01-shell.png') });
  const darkFill = await page.locator('.topbar > .vector-surface rect').evaluate(node => getComputedStyle(node).fill);
  await page.getByRole('button', { name: '设置', exact: true }).click();
  check('settings opens from vector button', await page.getByRole('dialog', { name: '工作台设置' }).isVisible());
  const settingsDialog = page.getByRole('dialog', { name: '工作台设置' });
  check('dialog background is SVG', await settingsDialog.locator(':scope > .vector-surface rect').count() === 1);
  const description = settingsDialog.locator('p').first();
  check('wrapped description preserves full copy', (await description.locator('svg').textContent()).includes('切换外观不会替换编辑会话'));
  check('SVG copy is text rather than an image announcement', await description.locator('[role="img"]').count() === 0);
  const inputMode = settingsDialog.getByRole('combobox').nth(0);
  await inputMode.focus();
  await page.keyboard.press('End');
  await page.keyboard.press('Tab');
  await page.waitForFunction(() => document.querySelector('.workspace-dialog select').value === 'compatible');
  check('native select keyboard choice paints SVG value', await inputMode.locator('..').locator('.vector-select-value svg text').textContent() === '中文兼容');
  await inputMode.selectOption('standard');
  const wrapping = settingsDialog.getByRole('checkbox', { name: '自动换行', exact: true });
  const checkedBefore = await wrapping.isChecked();
  const toggleBefore = await wrapping.locator('..').screenshot();
  await wrapping.focus();
  await page.keyboard.press('Space');
  check('SVG checkbox responds to keyboard and changes pixels', await wrapping.isChecked() !== checkedBefore && !toggleBefore.equals(await wrapping.locator('..').screenshot()));
  await page.keyboard.press('Space');
  check('label keeps checkbox name', await wrapping.isChecked() === checkedBefore);
  fs.writeFileSync(path.join(out, 'settings-dom.html'), await page.getByRole('dialog', { name: '工作台设置' }).evaluate(node => node.outerHTML));
  await page.getByRole('dialog', { name: '工作台设置' }).locator('label').first().getByRole('button').click();
  await page.waitForFunction(() => document.documentElement.dataset.theme === 'light');
  const lightFill = await page.locator('.topbar > .vector-surface rect').evaluate(node => getComputedStyle(node).fill);
  check('SVG surface follows light theme', lightFill !== darkFill && lightFill !== 'rgb(0, 0, 0)');
  await page.screenshot({ path: path.join(out, '02-settings-light.png') });
  await page.getByRole('button', { name: '关闭设置', exact: true }).click();
  check('dialog returns focus to trigger', await page.getByRole('button', { name: '设置', exact: true }).evaluate(node => document.activeElement === node));
  await page.getByRole('button', { name: '文件', exact: true }).click();
  check('file menu opens', await page.getByRole('menu').first().isVisible());
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: '全部文档', exact: true }).focus();
  await page.keyboard.press('Enter');
  check('keyboard activation still works', await page.getByRole('button', { name: '全部文档', exact: true }).evaluate(node => node.classList.contains('active')));
  await page.getByRole('button', { name: '新建笔记', exact: true }).last().click();
  const title = page.getByRole('textbox', { name: '笔记标题', exact: true });
  await title.fill('SVG 验收文档');
  await verifyVectorField(page, out, check);
  const editor = page.locator('.cm-content');
  await editor.focus();
  await page.keyboard.insertText('SVG 回归正文');
  await page.waitForFunction(() => window.vectorAcceptance.store.getState().draft?.content.source === 'SVG 回归正文');
  await page.keyboard.press('Control+a');
  await page.getByRole('button', { name: '加粗', exact: true }).click();
  await page.waitForFunction(() => window.vectorAcceptance.store.getState().draft.content.source === '**SVG 回归正文**');
  check('vector formatting button changes the real source', true);
  await page.getByRole('button', { name: '撤销编辑', exact: true }).click();
  await page.waitForFunction(() => window.vectorAcceptance.store.getState().draft.content.source === 'SVG 回归正文');
  check('formatting uses the original undo history', true);
  await verifyVectorEditor(page, out, check);
  await page.getByRole('button', { name: '可视表格', exact: true }).click();
  check('vector table panel opens', await page.getByRole('region', { name: '可视表格编辑' }).isVisible());
  await page.screenshot({ path: path.join(out, '05-editor-table-panel.png') });
  await page.getByRole('button', { name: '关闭表格编辑', exact: true }).click();
  await page.getByRole('tab', { name: '思维导图', exact: true }).click();
  await page.getByRole('button', { name: '新建独立导图', exact: true }).click();
  await page.waitForFunction(() => window.vectorAcceptance.mindmaps.get()?.document.topics.length > 0);
  await page.locator('.map-topic-text svg text').first().waitFor();
  check('mindmap topic text paints as SVG', await page.locator('.map-topic-text svg text').first().textContent() === '中心主题');
  const layout = page.getByRole('combobox', { name: '导图布局', exact: true });
  await layout.selectOption('right');
  await page.waitForFunction(() => window.vectorAcceptance.mindmaps.get().document.layout === 'right');
  check('vector layout selector updates the real map', true);
  check('inspector select keeps full-width layout', await page.locator('.map-inspector label > .vector-select').first().evaluate(node => node.getBoundingClientRect().width >= node.parentElement.clientWidth - 2));
  await page.locator('.map-canvas .react-flow__pane').click({ position: { x: 20, y: 20 } });
  const gap = page.getByRole('slider', { name: /分支间距/ });
  await gap.focus();
  await page.keyboard.press('End');
  await page.waitForFunction(() => window.vectorAcceptance.mindmaps.get().document.gap === 160);
  await page.keyboard.press('Home');
  await page.waitForFunction(() => window.vectorAcceptance.mindmaps.get().document.gap === 16);
  await page.keyboard.press('ArrowRight');
  await page.waitForFunction(() => window.vectorAcceptance.mindmaps.get().document.gap === 17);
  check('SVG range retains native Home End and arrow updates in the real map', await gap.inputValue() === '17');
  const gapBounds = await gap.boundingBox();
  await page.mouse.move(gapBounds.x + 9, gapBounds.y + gapBounds.height / 2);
  await page.mouse.down();
  await page.mouse.move(gapBounds.x + gapBounds.width * .75, gapBounds.y + gapBounds.height / 2, { steps: 8 });
  await page.mouse.up();
  check('native pointer drag updates range and map together', Number(await gap.inputValue()) > 100 && await page.evaluate(() => window.vectorAcceptance.mindmaps.get().document.gap) === Number(await gap.inputValue()));
  const gapControl = gap.locator('..');
  if (process.argv.includes('--input-negative-control')) await gapControl.locator(':scope > svg').evaluate(node => { node.style.visibility = 'hidden'; });
  const rangePainted = await gapControl.screenshot();
  await gapControl.locator(':scope > svg').evaluate(node => { node.style.visibility = 'hidden'; });
  check('SVG range changes visible pixels without native fallback', !rangePainted.equals(await gapControl.screenshot()));
  await gapControl.locator(':scope > svg').evaluate(node => { node.style.visibility = ''; });
  await page.screenshot({ path: path.join(out, '07-vector-range.png') });
  await page.locator('.map-topic').first().click();
  const color = page.locator('.map-color-field input[type="color"]').first();
  await color.fill('#e73562');
  check('native color value paints SVG swatch', await color.locator('..').locator('rect').getAttribute('fill') === '#e73562');
  check('color changes the rendered map topic', await page.locator('.map-topic-text').first().evaluate(node => getComputedStyle(node).color === 'rgb(231, 53, 98)'));
  const colorControl = color.locator('..');
  const colorPainted = await colorControl.screenshot();
  await colorControl.locator('svg').evaluate(node => { node.style.visibility = 'hidden'; });
  check('SVG swatch changes visible pixels without native fallback', !colorPainted.equals(await colorControl.screenshot()));
  await colorControl.locator('svg').evaluate(node => { node.style.visibility = ''; });
  await verifyVectorMapForms(page, out, check);
  await verifyVectorTopics(page, out, check);
  await page.screenshot({ path: path.join(out, '06-mindmap.png') });
  await page.getByRole('tab', { name: '文档', exact: true }).click();
  await title.waitFor();
  check('switching views preserves the note draft', await page.evaluate(() => window.vectorAcceptance.store.getState().draft.content.source === 'SVG 回归正文'));
  await page.setViewportSize({ width: 800, height: 700 });
  await page.evaluate(() => { document.documentElement.style.zoom = '1.5'; });
  check('SVG labels resize with CSS layout', await page.getByRole('button', { name: '设置', exact: true }).isVisible());
  await page.screenshot({ path: path.join(out, '03-narrow-150-percent.png') });
  await page.getByRole('button', { name: '设置', exact: true }).click();
  await page.waitForFunction(() => { const lines = [...document.querySelectorAll('.workspace-dialog p .vector-text-paint text')]; return lines.length > 1 && lines.every(node => node.getBBox().y >= -1); });
  const bounds = await page.locator('.workspace-dialog p .vector-text-paint').first().evaluate(node => ({ height: node.getBoundingClientRect().height / 1.5, lines: [...node.querySelectorAll('text')].map(text => ({ y: text.getBBox().y, height: text.getBBox().height })) }));
  check('wrapped copy stays inside SVG after zoom', bounds.lines.length > 1 && bounds.lines.every(line => line.y + line.height <= bounds.height + 2));
  check('scaled dialog stays inside viewport', await page.locator('.workspace-dialog').evaluate(node => { const rect=node.getBoundingClientRect(); return rect.top >= -1 && rect.left >= -1 && rect.bottom <= innerHeight + 1 && rect.right <= innerWidth + 1; }));
  await page.screenshot({ path: path.join(out, '04-wrapped-settings-150-percent.png') });
  await page.getByRole('button', { name: '关闭设置', exact: true }).click();
  await verifyScaledVectorField(page, out, check);
  await verifyVectorDates(page, out, check);
  await verifyVectorDocuments(page, out, check);
  await verifyPersistentVectorEditors(page,out,check);
  }
  check('no browser errors', errors.length === 0);
} finally {
  fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ checks, errors }, null, 2));
  if (browser && original) {
    const current = identity();
    assert.equal(current.ProcessId, original.ProcessId); assert.equal(current.ExecutablePath, original.ExecutablePath);
    assert.equal(current.CreationDate, original.CreationDate); assert.ok(current.CommandLine.includes(profile));
    await Promise.race([browser.close(), new Promise(resolve => setTimeout(resolve, 3000))]);
    if (child.exitCode === null) {
      const remaining = identity();
      if (remaining?.ProcessId === original.ProcessId && remaining.ExecutablePath === original.ExecutablePath && remaining.CreationDate === original.CreationDate && remaining.CommandLine.includes(profile)) child.kill();
    }
  }
}
console.info(JSON.stringify({ out, passed: checks.length, errors }));
