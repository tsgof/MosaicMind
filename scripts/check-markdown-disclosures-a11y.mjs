import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
const fixture = `# Accessibility fixture

\`\`\`js
Hidden folded source.
\`\`\`

+++ Supplement
Detail body marker.
+++

:::tabs
:: Windows
Windows installation.

:: macOS
Mac destination.[^mac]
:::

[^mac]: Mac definition.
`;

// CDP is restricted to fixture setup and observations. The acceptance actions use the real Windows keyboard.
const [manifest, phase, scale] = process.argv.slice(2);
const m = JSON.parse(readFileSync(manifest, 'utf8').replace(/^\uFEFF/u, ''));
assert.match(m.appId, /^com\.mosaicmind\.releasesmoke\.appearance\d+$/u);
assert.equal(path.dirname(m.executable).toLowerCase(), path.dirname(path.resolve(manifest)).toLowerCase());
assert.ok(Number.isInteger(m.pid) && Number.isInteger(m.port));
const proc = JSON.parse(execFileSync('powershell', ['-NoProfile', '-Command', `Get-Process -Id ${m.pid} | Select-Object Id,Path,@{n='startedAt';e={$_.StartTime.ToString('o')}} | ConvertTo-Json`], { encoding: 'utf8' }));
assert.equal(proc.Id, m.pid);
assert.equal(proc.Path.toLowerCase(), m.executable.toLowerCase());
assert.equal(Date.parse(proc.startedAt), Date.parse(m.startedAt));
const pages = (await (await fetch(`http://127.0.0.1:${m.port}/json/list`)).json()).filter(t => t.type === 'page');
assert.equal(pages.length, 1);
assert.match(pages[0].url, /^https?:\/\/tauri\.localhost\//u);
const ws = new WebSocket(pages[0].webSocketDebuggerUrl);
await new Promise((resolve, reject) => { ws.addEventListener('open', resolve); ws.addEventListener('error', reject); });
const checks = [], requests = new Map();
let sequence = 0;
ws.addEventListener('message', ({ data }) => {
  const message = JSON.parse(data);
  requests.get(message.id)?.(message);
});
const call = (method, params) => new Promise((resolve, reject) => {
  const id = ++sequence;
  const timer = setTimeout(() => { requests.delete(id); reject(Error(`CDP timeout: ${method}`)); }, 15_000);
  requests.set(id, message => {
    requests.delete(id);
    clearTimeout(timer);
    if (message.error) reject(Error(JSON.stringify(message.error)));
    else resolve(message.result);
  });
  ws.send(JSON.stringify({ id, method, params }));
});
const run = async (fn, ...args) => {
  const result = await call('Runtime.evaluate', { expression: `(${fn})(...${JSON.stringify(args)})`, awaitPromise: true, returnByValue: true });
  if (result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
  return result.result.value;
};
const wait = async (test, name) => {
  for (let i = 0; i < 120; i++) {
    const result = await test();
    if (result) return result;
    await new Promise(resolve => setTimeout(resolve, 125));
  }
  throw Error(`Wait failed: ${name}`);
};
const click = (name, selector = 'body') => run((name, selector) => {
  const button = [...document.querySelector(selector).querySelectorAll('button')].find(node =>
    node.getClientRects().length && (node.getAttribute('aria-label') ?? node.textContent.trim()) === name);
  if (!button) throw Error(`Missing button: ${name}`);
  button.click();
}, name, selector);
const appearance = '页面与阅读';
const mode = name => click(name, '[role="group"][aria-label="Markdown 显示方式"]');
const input = async kind => {
  await click(appearance);
  await run(kind => {
    const field = document.querySelector('select[aria-label="正文输入方式"]');
    field.value = kind;
    field.dispatchEvent(new Event('change', { bubbles: true }));
  }, kind);
  await click(appearance);
};
const stored = () => run(async () => {
  const rows = await window.__TAURI_INTERNALS__.invoke('plugin:sql|select', {
    db: 'sqlite:mosaicmind.db', values: [],
    query: 'SELECT content_json, revision, (SELECT count(*) FROM note_versions WHERE note_id=notes.id) AS versions FROM notes WHERE deleted_at IS NULL',
  });
  if (rows.length > 1) throw Error('Expected only one synthetic note');
  if (rows.length) return { source: JSON.parse(rows[0].content_json).source, revision: rows[0].revision, versions: rows[0].versions };
});
const summary = () => run(() => {
  const cm = document.querySelector('.cm-content');
  const source = cm?.cmTile.root.view.state.doc.toString();
  const active = document.activeElement;
  const pane = document.querySelector('.markdown-preview-pane');
  const detailsControl = active?.matches('summary') ? active : null;
  const focusTarget = active?.closest('.cherry-tabs--label') ?? detailsControl;
  const focusBounds = focusTarget?.getBoundingClientRect();
  const paneBounds = pane?.getBoundingClientRect();
  const foldBounds = document.querySelector('.cm-foldPlaceholder')?.getBoundingClientRect();
  const sourceBounds = cm?.closest('.cm-scroller')?.getBoundingClientRect();
  const withinWidth = (inner, outer) => !!inner && !!outer && inner.width > 0 && inner.left >= Math.max(0, outer.left) - 1 && inner.right <= Math.min(innerWidth, outer.right) + 1;
  return { source, scale: devicePixelRatio, viewport: [innerWidth, innerHeight],
    documentFits: document.documentElement.scrollWidth <= innerWidth + 1,
    previewFits: pane ? pane.scrollWidth <= pane.clientWidth + 1 : null,
    focusFits: withinWidth(focusBounds, paneBounds) && focusBounds.top >= Math.max(0, paneBounds.top) - 1 &&
      focusBounds.bottom <= Math.min(innerHeight, paneBounds.bottom) + 1,
    foldFits: withinWidth(foldBounds, sourceBounds) && foldBounds.top >= Math.max(0, sourceBounds.top) - 1 &&
      foldBounds.bottom <= Math.min(innerHeight, sourceBounds.bottom) + 1,
    active: { tag: active?.tagName, text: active?.textContent?.slice(0, 80), label: active?.getAttribute('aria-label'), role: active?.getAttribute('role'), id: active?.id },
    foldCount: document.querySelectorAll('.cm-foldPlaceholder').length, status: document.querySelector('.cm-w06-fold-status')?.textContent,
    details: document.querySelector('details.cherry-detail__single, .cherry-detail details')?.open,
    checked: [...document.querySelectorAll('.cherry-tabs--radio')].find(n => n.checked)?.parentElement.textContent,
    outline: getComputedStyle(active?.closest('.cherry-tabs--label') ?? active).outlineStyle };
});
try {
  const identity = await run(() => window.__TAURI_INTERNALS__.invoke('draft_recovery_environment'));
  assert.equal(identity.pid, m.pid);
  assert.equal(identity.appId, m.appId);
  assert.equal(identity.database.toLowerCase(), path.join(process.env.APPDATA, m.appId, 'mosaicmind.db').toLowerCase());
  const dir = path.dirname(manifest);
  if (phase === 'source-standard') {
    const previous = await stored();
    assert.ok(!previous || previous.source === '' || previous.source === fixture, 'unexpected existing data');
    if (!await run(() => !!document.querySelector('.cm-content'))) await click('新建笔记', '.view-empty');
    await wait(() => run(() => !!document.querySelector('.cm-content')), 'editor mount');
    await mode('源码'); await input('standard');
    await wait(() => run(() => document.querySelector('.cm-content')?.isContentEditable === true), 'standard editor');
    await new Promise(resolve => setTimeout(resolve, 440));
    await run(() => document.querySelector('.cm-content').cmTile.root.view.focus());
    if (previous?.source !== fixture) await call('Input.insertText', { text: fixture });
    const disk = await wait(async () => { const value = await stored(); return value?.source === fixture && value; }, 'saved fixture');
    writeFileSync(path.join(dir, 'baseline.json'), JSON.stringify(disk));
  } else if (phase === 'source-compatible') await input('compatible');
  else if (phase === 'preview') { await mode('阅读预览'); await wait(() => run(() => !!document.querySelector('.cherry-tabs--radio')), 'preview render'); }
  if (/^source-/u.test(phase)) {
    await run(() => {
      const view = document.querySelector('.cm-content').cmTile.root.view;
      const at = view.state.doc.toString().indexOf('```js') + '```js'.length;
      view.dispatch({ selection: { anchor: at }, scrollIntoView: true });
      const field = view.dom.querySelector('textarea.markdown-native-input');
      if (field) field.focus(); else view.focus();
    });
  }
  if (phase !== 'source-standard') assert.deepEqual(await stored(), JSON.parse(readFileSync(path.join(dir, 'baseline.json'), 'utf8')));
  const state = await summary();
  if (scale !== undefined) {
    assert.equal(state.scale, Number(scale), 'expected native WebView scale');
    assert.ok(state.documentFits, 'app must not overflow the desktop viewport');
    if (/^(?:detail-|mac-selected|footnote-return)/u.test(phase)) assert.ok(state.previewFits, 'preview must fit the pane');
    if (/^(?:detail-|mac-selected)/u.test(phase)) assert.ok(state.focusFits, 'focused control and inset ring must fit the visible viewport');
    if (/^(?:standard|compatible)-folded$/u.test(phase)) assert.ok(state.foldFits, 'source marker must fit the editor viewport');
  }
  if (/^(?:standard|compatible)-(?:folded|unfolded)$/u.test(phase)) {
    assert.equal(state.foldCount, phase.endsWith('-folded') ? 1 : 0);
    assert.equal(state.active.label, '笔记正文');
    assert.match(state.status, phase.endsWith('-folded') ? /已折叠源码/u : /已展开源码/u);
  }
  if (phase === 'detail-expanded') { assert.equal(state.details, true); assert.equal(state.active.tag, 'SUMMARY'); }
  if (phase === 'detail-collapsed') { assert.equal(state.details, false); assert.equal(state.active.tag, 'SUMMARY'); }
  if (phase === 'mac-selected') { assert.equal(state.checked, 'macOS'); assert.equal(state.active.tag, 'INPUT'); assert.equal(state.outline, 'solid'); }
  if (phase === 'footnote-return') { assert.equal(state.checked, 'macOS'); assert.match(state.active.id, /^markdown-preview-fnref-/u); }
  writeFileSync(path.join(dir, phase + '.json'), JSON.stringify({ identity, phase, state }, null, 2));
  console.log(JSON.stringify({ identity, phase, state }));
} finally { ws.close(); }
