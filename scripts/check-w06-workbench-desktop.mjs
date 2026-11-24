import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { checkGateIme, runGates, writeGateFixture } from './w06-release-gates.mjs';
import { foldFixture as fixture } from './cherry-source-fold-fixture.mjs';

// Run on the isolated Windows guest. CDP only prepares/observes the fixture
// and automates non-IME actions. Use the actual desktop mouse/keyboard for IME.
const [port, pid, phase, candidateText] = process.argv.slice(2);
const dir = path.dirname(process.argv[1]), id = 'com.mosaicmind.w06workbench';
if (phase === 'write-gate-fixture') { writeGateFixture(dir); process.exit(0); }
assert.match(port, /^\d+$/u); assert.match(pid, /^\d+$/u);
const targets = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).filter(t => t.type === 'page');
assert.equal(targets.length, 1);
assert.match(targets[0].url, /^http:\/\/tauri\.localhost\//u);
const ws = new WebSocket(targets[0].webSocketDebuggerUrl);
await new Promise((resolve, reject) => { ws.addEventListener('open', resolve); ws.addEventListener('error', reject); });
let seq = 0;
const requests = new Map(), errors = [];
ws.addEventListener('message', ({ data }) => {
  const m = JSON.parse(data);
  if (m.id) { const settle = requests.get(m.id); requests.delete(m.id); settle?.(m); }
  else if (m.method === 'Runtime.exceptionThrown' || m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m);
});
const call = (method, params) => new Promise((resolve, reject) => {
  const id = ++seq;
  const timer = setTimeout(() => { requests.delete(id); reject(new Error(`Timeout: ${method}`)); }, 15_000);
  requests.set(id, m => { clearTimeout(timer); m.error ? reject(new Error(JSON.stringify(m.error))) : resolve(m.result); });
  ws.send(JSON.stringify({ id, method, params }));
});
const run = async (fn, ...args) => {
  const result = await call('Runtime.evaluate', { expression: `(${fn})(...${JSON.stringify(args)})`, awaitPromise: true, returnByValue: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
  return result.result.value;
};
const waitFor = async (fn, ...args) => {
  for (let i = 0; i < 100; i++) {
    const result = await fn(...args);
    if (result) return result;
    await new Promise(resolve => setTimeout(resolve, 150));
  }
  throw new Error(`Wait failed: ${fn} / ${JSON.stringify(args)}`);
};
const snap = () => run(() => {
  const v = document.querySelector('.cm-content').cmTile.root.view;
  const sel = v.state.selection.main;
  const input = document.querySelector('textarea.markdown-native-input');
  return { source: v.state.doc.toString(), from: sel.from, to: sel.to, head: sel.head,
    folds: document.querySelectorAll('.cm-foldPlaceholder').length, native: !!input,
    focused: !!input && input === document.activeElement, inputValue: input?.value,
    mode: document.querySelector('.markdown-panes').dataset.mode,
    left: document.querySelector('.cm-content').innerText, right: document.querySelector('.markdown-preview')?.innerText,
    markers: [...document.querySelectorAll('.cm-foldGutter .cm-gutterElement:not([style*="visibility"]) > [title]')].map(m => m.parentElement.getBoundingClientRect().top) };
});
const stored = () => run(async () => {
  const rows = await window.__TAURI_INTERNALS__.invoke('plugin:sql|select', { db: 'sqlite:mosaicmind.db', values: [],
    query: `SELECT content_json,revision,(SELECT count(*) FROM note_versions WHERE note_id=notes.id) AS versions FROM notes WHERE deleted_at IS NULL` });
  if (rows.length > 1) throw new Error("Expected exactly one synthetic note");
  if (!rows.length) return null;
  return { source: JSON.parse(rows[0].content_json).source, revision: rows[0].revision, versions: rows[0].versions };
});
const button = (name, root = 'body') => run((name, root) => {
  const b = [...document.querySelector(root).querySelectorAll('button')].find(b => b.getClientRects().length && (b.getAttribute('aria-label') ?? b.textContent.trim()) === name);
  if (!b) throw new Error(`Missing button: ${name}`);
  b.click();
}, name, root);
const inputMode = async name => {
  await button('页面与阅读');
  await run(name => {
    const s = document.querySelector('select[aria-label="正文输入方式"]');
    s.value = name; s.dispatchEvent(new Event('change', { bubbles: true }));
  }, name);
  await button('页面与阅读');
  await waitFor(async () => (await snap()).native === (name === 'compatible'));
};
const mode = async name => {
  await button(name, '[role="group"][aria-label="Markdown 显示方式"]');
  await waitFor(async () => (await snap()).mode === (name === '分栏' ? 'split' : 'source'));
};
const needle = 'HIDDEN SECTION needle';
const eventLog = () => run(() => window.w06Ime);
const fold = async (index = 1) => {
  await run(index => [...document.querySelectorAll('.cm-foldGutter .cm-gutterElement:not([style*="visibility"]) > [title]')][index].click(), index);
  await waitFor(async () => (await snap()).folds === 1);
};
const file = (name, data) => writeFileSync(path.join(dir, `w06-${name}.json`), JSON.stringify(data, null, 2));
const shot = async name => writeFileSync(path.join(dir, `w06-${name}.png`), Buffer.from((await call('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
const check = (name, value) => { assert.ok(value, name); console.log(`PASS ${name}`); };
try {
  await call('Runtime.enable');
  const identity = await run(() => window.__TAURI_INTERNALS__.invoke('draft_recovery_environment'));
  assert.equal(identity.appId, id);
  assert.equal(identity.pid, Number(pid));
  assert.equal(path.normalize(identity.database).toLowerCase(), path.join(process.env.APPDATA, id, 'mosaicmind.db').toLowerCase());
  if (phase === 'identity') {
    console.log(JSON.stringify(identity));
  } else if (/^gate-ime-(?:arm|position|pending|commit|undo)$/u.test(phase)) {
    await checkGateIme({ run, waitFor, file, shot, check }, phase);
  } else if (phase === 'release-gates') {
    await runGates({ run, waitFor, button, inputMode, mode, shot, file, check, call });
  } else if (phase === 'prepare' || phase === 'rearm') {
    const existing = await stored();
    if (phase === 'prepare') {
      assert.ok(!existing || existing.source === '', 'expected a fresh isolated note');
      if (!await run(() => !!document.querySelector('.cm-content'))) await button('新建笔记');
    } else {
      assert.equal(existing?.source, fixture, 'rearm only accepts the saved synthetic fixture');
      await run(() => {
        if (!document.querySelector('.cm-content')) {
          const item = document.querySelector('.note-list-item, .note-tab[role="tab"]');
          if (!item) throw new Error('Open the saved synthetic note in the isolated UI');
          item.click();
        }
      });
    }
    await waitFor(() => run(() => !!document.querySelector('.cm-content')));
    await mode('源码');
    await inputMode('standard');
    if (phase === 'prepare') {
      await run(() => document.querySelector('.cm-content').focus());
      await call('Input.insertText', { text: fixture });
    }
    const saved = await waitFor(async () => { const s = await stored(); return s?.source === fixture && s; });
    await inputMode('compatible');
    await mode('分栏');
    await waitFor(async () => (await snap()).right?.includes(needle));
    await run(() => { const v = document.querySelector('.cm-content').cmTile.root.view; v.dispatch({ selection: { anchor: 0 }, scrollIntoView: true }); v.scrollDOM.scrollTop = 0; });
    check('only four heading markers, no fence/quote/table markers', (await snap()).markers.length === 4);
    const before = await snap();
    await fold();
    const start = await snap();
    check('only left source folds; full preview remains', !start.left.includes(needle) && start.right.includes(needle) && start.source === fixture);
    check('fold preserves selection', start.head === before.head && start.from === before.from && start.to === before.to);
    for (const action of [() => mode('源码'), () => inputMode('standard'), () => mode('分栏'), () => inputMode('compatible')]) {
      await action();
      const x = await snap();
      assert.deepEqual([x.source, x.from, x.to, x.folds], [start.source, start.from, start.to, 1]);
    }
    check('fold state survives source/split and compatible/standard switches', true);
    await run(() => {
      const left = document.querySelector('.cm-scroller'), right = document.querySelector('.markdown-preview');
      left.scrollTop = 0; right.scrollTop = 0;
    });
    await new Promise(resolve => setTimeout(resolve, 1800));
    assert.deepEqual(await stored(), saved);
    check('fold does not write source, create a revision or create a version', true);
    await run(() => {
      window.w06Ime = [];
      for (const type of ['keydown', 'compositionstart', 'compositionupdate', 'compositionend', 'beforeinput', 'input']) {
        document.querySelector('.markdown-source').addEventListener(type, e => {
          window.w06Ime.push({ type, trusted: e.isTrusted, data: e.data, key: e.key, target: e.target.className });
        }, true);
      }
    });
    await shot('01-split-folded'); file('baseline', { identity, saved, start });
  } else if (phase === 'pending') {
    const s = await snap(), log = await eventLog();
    check('first click is in the folded title and focuses native textarea', s.focused && s.inputValue.startsWith('## Fold section') && s.folds === 1);
    check('first pinyin keystroke reaches the real native preedit', log.some(e => e.trusted && e.type === 'compositionupdate' && e.data === 'n'));
    check('all pinyin arrives without writing any Markdown', s.source === fixture && /ni'?hao/u.test(s.inputValue) && !log.some(e => e.type === 'compositionend'));
    assert.equal((await stored()).source, fixture);
    file('ime-pending', { snapshot: s, log });
  } else if (phase === 'commit' || phase === 'undo') {
    const s = await snap(), log = await eventLog();
    const expected = fixture.replace('## Fold section', '## Fold section' + candidateText);
    check(phase === 'commit' ? 'candidate changes exactly the active folded heading' : 'one real Ctrl+Z restores entire source', s.source === (phase === 'commit' ? expected : fixture) && s.folds === 1);
    // This WebView2 reports compositionend as untrusted for real Microsoft Pinyin.
    // The browser's actual final input must still be trusted.
    check('trusted native input committed the candidate and composition ended',
      log.some(e => e.trusted && e.type === 'input' && e.data === candidateText) &&
      log.some(e => e.type === 'compositionend' && e.data === candidateText));
    file(`ime-${phase}`, { snapshot: s, log }); await shot(`ime-${phase}`);
  } else if (phase === 'navigation') {
    await button('查找替换');
    await run(needle => {
      const f = document.querySelector('textarea[aria-label="查找文本"]');
      f.focus(); f.value = needle; f.dispatchEvent(new Event('input', { bubbles: true }));
    }, needle);
    await waitFor(async () => { const s = await snap(); return s.folds === 0 && s.source.slice(s.from, s.to) === needle; });
    check('find reveals and selects hidden result', true); await shot('02-search-reveal');
    await run(() => document.querySelector('textarea[aria-label="查找文本"]').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
    await run(() => { const v = document.querySelector('.cm-content').cmTile.root.view; v.dispatch({ selection: { anchor: 0 }, scrollIntoView: true }); v.scrollDOM.scrollTop = 0; });
    await fold();
    await button('展开文档目录');
    await button('Nested jump target', 'nav[aria-label="当前文档目录"]');
    await waitFor(async () => { const s = await snap(); return s.folds === 0 && s.head === fixture.indexOf('### Nested jump target'); });
    check('outline reveals and positions nested heading', true); await shot('03-outline-reveal');
    await button('收起文档目录');
    const start = await snap();
    await call('Input.insertText', { text: 'X' });
    const edited = fixture.slice(0, start.head) + 'X' + fixture.slice(start.head);
    await waitFor(async () => (await snap()).source === edited);
    // Keep a nonempty range, so collapsing the selection on a switch would fail.
    await run(({ head }) => {
      const v = document.querySelector('.cm-content').cmTile.root.view;
      v.dispatch({ selection: { anchor: head, head: head + 3 }, scrollIntoView: true });
    }, await snap());
    const s = await snap();
    assert.equal(s.to - s.from, 3);
    for (const action of [() => mode('源码'), () => inputMode('standard'), () => mode('分栏'), () => inputMode('compatible')]) {
      await action();
      const x = await snap();
      assert.deepEqual([x.source, x.from, x.to], [s.source, s.from, s.to]);
    }
    check('mode/input round trip keeps current draft and selection', true); await shot('04-switch');
    const persisted = await waitFor(async () => { const d = await stored(); return d?.source === edited && d; });
    await run(() => { const input = document.querySelector('textarea.markdown-native-input'); input.focus(); });
    for (const type of ['keyDown', 'keyUp']) await call('Input.dispatchKeyEvent', { type, key: 'z', code: 'KeyZ', windowsVirtualKeyCode: 90, modifiers: 2 });
    await waitFor(async () => (await snap()).source === fixture);
    const restored = await waitFor(async () => { const d = await stored(); return d?.source === fixture && d; });
    check('undo history survives both switches and original SQLite path saves restored Markdown', restored.revision > persisted.revision);
    file('navigation', { edited: persisted, restored }); await shot('05-saved');
  } else if (phase === 'inspect') {
    console.log(JSON.stringify({ identity, snapshot: await snap(), stored: await stored(), events: await eventLog() }));
  } else throw new Error(`Unknown W06 phase: ${phase}`);
  assert.deepEqual(errors, []);
} finally { ws.close(); }
