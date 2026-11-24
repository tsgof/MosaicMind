import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { foldFixture as fixture } from './cherry-source-fold-fixture.mjs';

// Run in the isolated Windows guest, using the built-in Node 22+ WebSocket.
// CDP prepares the fixture and reads state. Use a physical/Hyper-V keyboard
// for the IME interaction (never CDP Input.imeSetComposition).
const [manifest, phase, candidate] = process.argv.slice(2);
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
const snapshot = () => run(() => {
  const view = document.querySelector('.cm-content').cmTile.root.view;
  const field = view.dom.querySelector('textarea.markdown-native-input');
  const fold = view.dom.querySelector('.cm-foldPlaceholder');
  const box = fold?.getBoundingClientRect();
  return { source: view.state.doc.toString(), caret: view.state.selection.main.head, count: view.dom.querySelectorAll('.cm-foldPlaceholder').length,
    focused: field === document.activeElement, preedit: field?.value, composing: !!view.dom.closest('[data-w06-composing]'),
    hidden: !view.contentDOM.textContent.includes('HIDDEN FENCE needle'), preview: document.querySelector('.markdown-preview-body')?.textContent.includes('HIDDEN FENCE needle'),
    fold: box && { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) }, events: window.disclosuresIme ?? [] };
});
const check = (label, value) => { assert.ok(value, label); checks.push(label); };
const resultPath = path.join(path.dirname(manifest), `${phase}.json`);
const baseline = path.join(path.dirname(manifest), 'arm.json');
try {
  const identity = await run(() => window.__TAURI_INTERNALS__.invoke('draft_recovery_environment'));
  assert.equal(identity.pid, m.pid);
  assert.equal(identity.appId, m.appId);
  assert.equal(identity.database.toLowerCase(), path.join(process.env.APPDATA, m.appId, 'mosaicmind.db').toLowerCase());
  let disk, state;
  if (phase === 'arm') {
    const previous = await stored();
    assert.ok(!previous || previous.source === '' || previous.source === fixture, 'Expected only the synthetic fixture');
    if (!await run(() => !!document.querySelector('.cm-content'))) {
      if (previous) await run(() => document.querySelector('.note-list-item, .note-tab[role="tab"]').click());
      else await click('新建笔记', '.view-empty');
    }
    await wait(() => run(() => !!document.querySelector('.cm-content')), 'editor mount');
    await mode('源码');
    await input('standard');
    if (previous?.source !== fixture) {
      await wait(() => run(() => document.querySelector('.cm-content')?.isContentEditable === true), 'standard editor is editable');
      await new Promise(resolve => setTimeout(resolve, 350));
      await run(() => document.querySelector('.cm-content').cmTile.root.view.focus());
      await call('Input.insertText', { text: fixture });
    }
    disk = await wait(async () => { const result = await stored(); return result?.source === fixture && result; }, 'durable fixture');
    await mode('分栏');
    await input('compatible');
    await wait(async () => (await snapshot()).preview, 'fence in the preview');
    const caret = fixture.indexOf('Outside text.') + 'Outside text.'.length;
    await run((caret, fence) => {
      const view = document.querySelector('.cm-content').cmTile.root.view;
      view.dispatch({ selection: { anchor: caret }, scrollIntoView: true });
      const y = view.documentTop + view.lineBlockAt(fence).top;
      const marker = [...view.dom.querySelectorAll('.cm-foldGutter .cm-gutterElement:not([style*="visibility"]) > [title]')]
        .find(node => Math.abs(node.parentElement.getBoundingClientRect().top - y) < 2);
      if (!view.dom.querySelector('.cm-foldPlaceholder')) {
        if (!marker) throw Error('Expected fence fold marker');
        marker.click();
      }
      view.dom.querySelector('textarea.markdown-native-input').focus({ preventScroll: true });
      const log = window.disclosuresIme = [];
      window.disclosuresImeEvents?.abort();
      const events = window.disclosuresImeEvents = new AbortController();
      for (const type of ['compositionstart', 'compositionupdate', 'compositionend', 'beforeinput', 'input', 'pointerdown', 'mousedown', 'click']) {
        document.addEventListener(type, e => log.push({ type, trusted: e.isTrusted, data: e.data,
          foldControl: !!e.target.closest?.('.cm-foldGutter,.cm-foldPlaceholder') }), { capture: true, signal: events.signal });
      }
    }, caret, fixture.indexOf('```js'));
    state = await snapshot();
    check('adjacent paragraph focused, fence folded only in source', state.source === fixture && state.caret === caret && state.focused && state.count === 1 && state.hidden && state.preview);
  } else {
    const before = JSON.parse(readFileSync(baseline, 'utf8'));
    state = await snapshot();
    if (phase === 'pending') {
      disk = await stored();
      check('trusted Microsoft Pinyin input entered preedit without a commit', state.events.some(e => e.type === 'compositionupdate' && e.trusted && e.data === 'n') &&
        /ni'?hao/u.test(state.preedit) && state.composing && !state.events.some(e => e.type === 'compositionend'));
      assert.deepEqual(disk, before.disk);
      check('preedit leaves source, SQLite revision and versions untouched', state.source === fixture);
      check('fold remains in place and native input retains focus', state.count === 1 && state.hidden && state.preview && state.focused);
    } else if (phase === 'after-fold-click') {
      state = await wait(async () => { const now = await snapshot(); return !now.composing && now; }, 'native preedit settled');
      disk = await stored();
      assert.deepEqual(disk, before.disk);
      check('real fold click cannot publish unconfirmed transliteration or move the caret', state.source === fixture &&
        state.caret === before.state.caret && !state.preedit.includes("ni'hao") && state.count === 1 && state.focused);
      check('observed a trusted fold-control press after OS-ended preedit',
        state.events.some(e => e.type === 'compositionend') && state.events.some(e => e.type === 'pointerdown' && e.trusted && e.foldControl));
    } else if (phase === 'commit' || phase === 'undo') {
      assert.match(candidate ?? '', /^\p{Script=Han}{2}$/u);
      const edited = fixture.slice(0, before.state.caret) + candidate + fixture.slice(before.state.caret);
      const expected = phase === 'commit' ? edited : fixture;
      disk = await wait(async () => { const result = await stored(); return result?.source === expected && result; }, 'durable committed or undone edit');
      state = await snapshot();
      check('real candidate confirmation produced trusted input', state.events.some(e => e.type === 'input' && e.trusted && e.data === candidate) &&
        state.events.some(e => e.type === 'compositionend' && e.data === candidate) && !state.composing);
      check(phase === 'commit' ? 'commit only inserts the candidate in the adjacent paragraph' : 'one Ctrl+Z restores the entire source', state.source === expected);
      check('commit and undo preserve the folded fence and the complete preview', state.count === 1 && state.hidden && state.preview);
    } else throw Error('Expected arm, pending, after-fold-click, commit or undo');
  }
  writeFileSync(resultPath, JSON.stringify({ checks, identity, state, disk }, null, 2));
  console.log(JSON.stringify({ phase, checks, fold: state.fold, caret: state.caret, revision: disk.revision, events: state.events }));
} catch (error) {
  writeFileSync(resultPath, JSON.stringify({ error: String(error.stack), checks, state: await snapshot().catch(() => null) }, null, 2));
  throw error;
} finally {
  ws.close();
}
