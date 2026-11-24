import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
const [port, pid, phase] = process.argv.slice(2);
const dir = path.dirname(process.argv[1]), id = 'com.mosaicmind.w0407continuation';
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
const source = '# W04 W07 Synthetic\n\nAlpha targeted paragraph  \nAlpha second line\n\nBeta neighbor paragraph\n\nGamma neighbor paragraph\n\n> Single quote fixture\n\n> > Nested quote\n\nFormula $x^2+1$.\n';
const alpha = 'Alpha targeted paragraph  \nAlpha second line';
const moved = source.replace(`${alpha}\n\nBeta neighbor paragraph\n\nGamma neighbor paragraph`, `Beta neighbor paragraph\n\nGamma neighbor paragraph\n\n${alpha}`);
const quoted = source.replace(alpha, '> Alpha targeted paragraph  \n> Alpha second line');
const plain = source.replace('> Single quote fixture', 'Single quote fixture');
const blankAt = source.indexOf('\n\n') + 1;
const placeSource = (text) => source.slice(0, blankAt) + text + source.slice(blankAt);
const persisted = plain + '\nNative restart marker.\n';
const stored = async () => run(async () => {
  const rows = await window.__TAURI_INTERNALS__.invoke('plugin:sql|select', {
    db:'sqlite:mosaicmind.db', values:[], query:'SELECT title, content_json, revision FROM notes WHERE deleted_at IS NULL'
  });
  if (rows.length > 1) throw new Error('not a dedicated synthetic single-note library');
  return rows.length ? { source:JSON.parse(rows[0].content_json).source, revision:rows[0].revision } : null;
});
const ready = () => waitFor(() => run(() => !!document.querySelector('.markdown-preview[aria-busy=false] .markdown-preview-body')));
const select = text => run(text => {
  const v = document.querySelector('.cm-content').cmTile.root.view;
  const at = typeof text === 'number' ? text : v.state.doc.toString().indexOf(text);
  if (at < 0) throw new Error('fixture target not found');
  v.dispatch({ selection: { anchor:at }, scrollIntoView:true });
  (v.dom.querySelector('.markdown-native-input') ?? v.contentDOM).focus({ preventScroll:true });
}, text);
const key = async (key, code, vk, modifiers = 0) => {
  for (const type of ['keyDown','keyUp']) await call('Input.dispatchKeyEvent',{ type,key,code,windowsVirtualKeyCode:vk,modifiers });
};
const savepoint = async expected => waitFor(async () => { const actual = await stored(); return actual?.source === expected && actual; });
const shot = async name => writeFileSync(path.join(dir, `w0407-${name}.png`), Buffer.from((await call('Page.captureScreenshot', { format:'png' })).data,'base64'));
const check = (name, condition) => { assert.ok(condition,name); console.log(`PASS ${name}`); };
const menu = () => run(() => document.querySelector('.markdown-paragraph-menu')?.innerText || '');
const visible = selector => run(selector => !!document.querySelector(`${selector}:not([hidden])`)?.getClientRects().length, selector);
const chose = label => run(label => {
  const option = [...document.querySelectorAll('.cherry-suggester-panel:not([hidden]) [role="option"]')]
    .find(item => item.textContent.trim() === label);
  if (!option) throw new Error(`Missing candidate ${label}`);
  const box = option.getBoundingClientRect();
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}, label);
const mouse = (type, point, held = false) => call('Input.dispatchMouseEvent', {
  type, ...point, buttons: held ? 1 : 0, ...type === 'mouseMoved' ? {} : { button: 'left', clickCount: 1 },
});
const clickAt = async point => { await mouse('mouseMoved', point); await mouse('mousePressed', point, true); await mouse('mouseReleased', point); };
const conversion = async (text, label) => {
  await ready(); await select(text);
  await key('F10','F10',121,10); await waitFor(menu);
  const point = await run(label => {
    const button = [...document.querySelectorAll('.markdown-paragraph-menu button:not(:disabled)')].find(item => item.textContent.trim() === label);
    if (!button) throw new Error(`Missing conversion ${label}`);
    const box = button.getBoundingClientRect();
    return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
  }, label);
  await clickAt(point);
};
const atText = text => run(text => {
  const v = document.querySelector('.cm-content').cmTile.root.view;
  const i = v.state.doc.toString().indexOf(text);
  if (i < 0) throw new Error(`Missing ${text}`);
  const a = v.coordsAtPos(i + 1);
  return { x: a.left + 1, y: (a.top + a.bottom) / 2 };
}, text);
const atHandle = () => run(() => {
  const r = document.querySelector('.markdown-paragraph-handle')?.getBoundingClientRect();
  return r && { x: r.left + r.width / 2, y: r.top + r.height / 2 };
});
const undo = () => key('z','KeyZ',90,2);
const openStoredNote = async () => {
  if (await run(() => !!document.querySelector('.cm-content'))) return;
  const listed = () => run(() => !!document.querySelector('.note-list-item')?.getClientRects().length);
  if (!await listed()) await button('显示导航');
  await waitFor(listed);
  await run(() => document.querySelector('.note-list-item').click());
  await waitFor(() => run(() => !!document.querySelector('.cm-content')));
};
const renderSource = async expected => waitFor(async () => (await snap()).source === expected);
try {
  await call('Runtime.enable');
  await waitFor(() => run(() => !!window.__TAURI_INTERNALS__));
  const identity = await run(() => window.__TAURI_INTERNALS__.invoke('draft_recovery_environment'));
  assert.equal(identity.appId, id);
  assert.equal(identity.pid, Number(pid));
  assert.equal(path.normalize(identity.database).toLowerCase(), path.join(process.env.APPDATA, id, 'mosaicmind.db').toLowerCase());
  console.log(JSON.stringify(identity));
  if (phase === 'inspect') {
    console.log(JSON.stringify({ stored: await stored(), state: await snap(), imeEvents: await run(() => window.w0407OsIme) }));
  } else if (phase === 'verify' || phase === 'resume' || phase === 'repeat') {
    if (phase === 'verify') {
      assert.equal(await stored(), null);
      await button('新建笔记');
      await waitFor(() => run(() => !!document.querySelector('.cm-content')));
      await mode('源码');
      await inputMode('standard');
      await select(0);
      await call('Input.insertText', { text:source });
    } else {
      await savepoint(phase === 'repeat' ? persisted : source);
      await openStoredNote();
      if (phase === 'repeat') {
        await mode('源码'); await inputMode('standard');
        await renderSource(persisted);
        const quoteAt = persisted.indexOf('Single quote fixture');
        await run(({ quoteAt, tail }) => {
          const view = document.querySelector('.cm-content').cmTile.root.view;
          view.dispatch({ changes: [{ from: quoteAt, insert: '> ' }, { from: tail, to: view.state.doc.length }] });
        }, { quoteAt, tail: plain.length });
      }
    }
    await savepoint(source);
    if (await visible('button[aria-label="隐藏导航"]')) await button('隐藏导航');
    for (const [label, input] of [['源码','standard'],['分栏','compatible']]) {
      await mode(label); await inputMode(input); await ready();
      await select('Alpha targeted');
      const from = await atText('Alpha targeted'), to = await atText('Gamma neighbor');
      await mouse('mouseMoved', from);
      const handle = await waitFor(atHandle);
      await mouse('mouseMoved', handle);
      await mouse('mousePressed', handle, true);
      for (let i = 1; i <= 8; i++) await mouse('mouseMoved', { x: handle.x+(to.x-handle.x)*i/8, y: handle.y+(to.y-handle.y)*i/8 }, true);
      try { await waitFor(() => visible('.markdown-paragraph-drop-line')); }
      catch (err) { await mouse('mouseReleased', to); throw err; }
      const pinned = await stored();
      check(`${input}: preview does not write draft or SQLite`, (await snap()).source === source && pinned.source === source);
      await shot(`${input}-drag-before-release`);
      await mouse('mouseReleased', to);
      check(`${input}: drag reorders three blocks and commits exact source`, (await savepoint(moved)).revision > pinned.revision);
      await undo(); await renderSource(source); await savepoint(source);
      check(`${input}: one undo persists the original after drag`, true);
      await conversion('Alpha targeted', '转为引用');
      await savepoint(quoted);
      await shot(`${input}-quote`);
      await undo(); await renderSource(source); await savepoint(source);
      check(`${input}: multiline conversion, exact trailing spaces and one undo`, true);
      await conversion('Single quote fixture', '转为段落');
      await savepoint(plain);
      await undo(); await renderSource(source); await savepoint(source);
      check(`${input}: single quote returns to paragraph and undo persists`, true);

      await select(blankAt);
      await call('Input.insertText', { text:'/' });
      await waitFor(() => visible('.cherry-suggester-panel'));
      await call('Input.insertText', { text:'lin' });
      await waitFor(async () => (await run(() => [...document.querySelectorAll('.cherry-suggester-panel:not([hidden]) [role="option"]')].map(x => x.textContent.trim()))).join(',') === '超链接');
      await shot(`${input}-slash-filtered`);
      await clickAt(await chose('超链接'));
      const linked = placeSource('[标题](https://example.com)');
      await savepoint(linked);
      const selection = await snap();
      check(`${input}: slash link persists and selects the title`, selection.source.slice(selection.from, selection.to) === '标题');
      await undo(); await savepoint(placeSource('/lin'));
      await select('Alpha targeted');
      // Remove the independently typed trigger using its exact range, never replacing the whole document.
      await run((from,to) => {
        const view = document.querySelector('.cm-content').cmTile.root.view;
        view.dispatch({ changes:{from,to} });
      }, blankAt, blankAt+4);
      await savepoint(source);
      check(`${input}: one undo restores typed slash query`, true);

      await select(blankAt);
      await call('Input.imeSetComposition', { text:'【', selectionStart:1, selectionEnd:1 });
      check(`${input}: composition does not show a punctuation candidate or commit SQLite`, !await visible('.cherry-suggester-panel') && (await stored()).source === source);
      await shot(`${input}-ime-pending`);
      await call('Input.insertText', { text:'【' });
      await waitFor(() => visible('.cherry-suggester-panel'));
      await savepoint(placeSource('【'));
      await shot(`${input}-punctuation`);
      await clickAt(await chose('[]'));
      await savepoint(placeSource('[]'));
      check(`${input}: punctuation acceptance persists and places caret between brackets`, (await snap()).head === blankAt + 1);
      await undo(); await savepoint(placeSource('【'));
      check(`${input}: one undo restores the committed punctuation`, true);
      await run(from => {
        const view = document.querySelector('.cm-content').cmTile.root.view;
        view.dispatch({ changes:{from,to:from+1} });
      }, blankAt);
      await savepoint(source);
    }
    await conversion('Single quote fixture', '转为段落');
    await savepoint(plain);
    await select(plain.length);
    await call('Input.insertText', { text:'\nNative restart marker.\n' });
    const saved = await savepoint(persisted);
    writeFileSync(path.join(dir,'restart-expectation.json'), JSON.stringify(saved, null, 2));
    await shot('before-restart');
  } else if (phase === 'restart') {
    const { readFileSync } = await import('node:fs');
    const saved = JSON.parse(readFileSync(path.join(dir, 'restart-expectation.json'),'utf8'));
    assert.equal(saved.source, persisted);
    assert.deepEqual(await savepoint(persisted), saved);
    await openStoredNote();
    await renderSource(persisted);
    check('normal restart restores byte-exact stored source and revision, without transient menus', !await menu() && !await visible('.cherry-suggester-panel'));
    await shot('after-restart');
  } else if (phase === 'os-ime-prepare') {
    await savepoint(persisted); await openStoredNote();
    if (await visible('button[aria-label="隐藏导航"]')) await button('隐藏导航');
    await mode('分栏'); await inputMode('compatible'); await ready(); await select(blankAt);
    await run(() => {
      if (window.w0407OsIme) throw new Error('Duplicate native IME preparation');
      window.w0407OsIme = [];
      for (const type of ['compositionstart', 'compositionupdate', 'compositionend']) document.addEventListener(type, e => {
        window.w0407OsIme.push({ type: e.type, data: e.data, trusted: e.isTrusted });
      }, true);
    });
  } else if (phase === 'os-ime-pending') {
    const events = await run(() => window.w0407OsIme);
    check('Windows Pinyin has an active trusted preedit', events.some(e => e.trusted && e.type === 'compositionupdate') && !events.some(e => e.type === 'compositionend'));
    check('preedit does not show writing candidates or change SQLite', !await visible('.cherry-suggester-panel') && (await stored()).source === persisted);
    await shot('os-ime-pending');
  } else if (phase === 'os-ime-commit') {
    const events = await run(() => window.w0407OsIme);
    const current = (await snap()).source;
    const committed = current.slice(blankAt, current.length - (persisted.length - blankAt));
    // Windows can send an empty compositionend.data and publish the final text in input.
    check('Windows Pinyin preedit was trusted and its physical confirmation committed Han text',
      events.some(e => e.trusted && e.type === 'compositionupdate') && /^\p{Script=Han}+$/u.test(committed));
    await savepoint(persisted.slice(0, blankAt) + committed + persisted.slice(blankAt));
    check('committed Chinese words do not open the punctuation selector', !await visible('.cherry-suggester-panel'));
    check('compatible projection shows the newly joined paragraph exactly once', await run(() => {
      const input = document.querySelector('.markdown-native-input');
      const overlays = [...document.querySelectorAll('.cm-content .cm-line:not(.cm-native-source-line)')];
      return input?.value.includes('Alpha targeted paragraph') && !overlays.some(line => line.textContent.includes('Alpha targeted paragraph'));
    }));
    await shot('os-ime-committed');
    await undo(); await savepoint(persisted);
    check('one undo restores the isolated note after Windows Pinyin', true);
  } else if (phase === 'os-punctuation-choice') {
    const withToken = token => persisted.slice(0, blankAt) + token + persisted.slice(blankAt);
    await savepoint(withToken('[]'));
    check('physical Chinese punctuation selection saves paired brackets with the caret between them', (await snap()).head === blankAt + 1);
    await shot('os-ime-brackets');
    await undo(); await savepoint(withToken('【'));
    check('one undo restores the Windows Pinyin punctuation', true);
    await undo();
    writeFileSync(path.join(dir, 'restart-expectation.json'), JSON.stringify(await savepoint(persisted), null, 2));
  } else if (phase !== 'identity') throw new Error('unknown phase');
  assert.deepEqual(errors, []);
  console.log('WebView console errors: 0');
} finally { ws.close(); }
