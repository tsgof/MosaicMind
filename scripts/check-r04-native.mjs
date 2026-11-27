import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { formulaAcceptanceFixture, portableFormulaFixture, inlineLatex, blockLatex } from './cherry-formula-fixture.mjs';

import { externalVideoDesktopFixture, verifyExternalVideo } from './check-external-video-native.mjs';

const [port, pid, phase, hash] = process.argv.slice(2);
const dir = path.dirname(fileURLToPath(import.meta.url));
const id = process.argv[6] ?? 'com.mosaicmind.r04native';
const svgScenario = /^com\.mosaicmind\.r04svg\d{14}$/u.test(id);
const externalVideo = /^com\.mosaicmind\.remotevideo\d{14}$/u.test(id);
assert.ok(externalVideo || svgScenario || id === 'com.mosaicmind.r04native');
const source = externalVideo ? externalVideoDesktopFixture : svgScenario ? portableFormulaFixture : formulaAcceptanceFixture;
const exe = path.join(dir, 'MosaicMind-R04-Test.exe');
const profile = path.join(dir, 'webview', 'EBWebView');
const evidence = path.join(dir, 'evidence');
assert.equal(process.platform, 'win32');
assert.match(port, /^\d+$/u);
assert.match(pid, /^\d+$/u);
assert.match(hash, /^[\da-f]{64}$/iu);
const ps = command => execFileSync('powershell.exe', ['-NoProfile', '-STA', '-Command', command], { encoding: 'utf8' }).trim();
const quote = text => `'${text.replaceAll("'", "''")}'`;
const launch = JSON.parse(readFileSync(path.join(dir, 'launch.json'), 'utf8').replace(/^\uFEFF/u, ''));
assert.equal(launch.Id, Number(pid));
assert.equal(launch.Path.toLowerCase(), exe.toLowerCase());
const identityCheck = ps(`$p = Get-Process -Id ${pid}; $p.Path; $p.StartTime.ToFileTimeUtc(); (Get-FileHash -LiteralPath ${quote(exe)}).Hash; Get-CimInstance Win32_Process -Filter "name='msedgewebview2.exe'" | Where-Object { $_.CommandLine.Contains(${quote(`--user-data-dir="${profile}"`)}) -and $_.CommandLine.Contains('--remote-debugging-port=${port}') -and $_.ParentProcessId -eq ${pid} } | Select-Object -ExpandProperty CommandLine`);
const [actualExe, started, actualHash, profileCommand] = identityCheck.split(/\r?\n/u);
assert.equal(actualExe.toLowerCase(), exe.toLowerCase());
assert.equal(started, launch.FileTime);
assert.equal(actualHash.toLowerCase(), hash.toLowerCase());
assert.ok(profileCommand, 'dedicated WebView2 browser process missing');
mkdirSync(evidence, { recursive: true });
const targets = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).filter(t => t.type === 'page');
assert.equal(targets.length, 1);
assert.match(targets[0].url, /^http:\/\/tauri\.localhost\//u);
const ws = new WebSocket(targets[0].webSocketDebuggerUrl);
await new Promise((resolve, reject) => { ws.addEventListener('open', resolve); ws.addEventListener('error', reject); });
let seq = 0;
const requests = new Map(), errors = [], checks = [];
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
  const r = await call('Runtime.evaluate', { expression: `(${fn})(...${JSON.stringify(args)})`, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
  return r.result.value;
};
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const wait = async (name, fn, count = 100) => {
  for (let i = 0; i < count; i++) { const v = await fn(); if (v) return v; await sleep(120); }
  throw new Error(`Wait failed: ${name}`);
};
const mark = name => { checks.push(name); console.log(`PASS ${name}`); };
const shot = async name => writeFileSync(path.join(evidence, `${name}.png`), Buffer.from((await call('Page.captureScreenshot', { format:'png' })).data,'base64'));
const stored = () => run(() => window.__TAURI_INTERNALS__.invoke('plugin:sql|select', {
  db:'sqlite:mosaicmind.db', values:[], query:'SELECT id, title, content_json, revision FROM notes ORDER BY id'
}));
const snapshot = async () => ({ draft: await run(() => {
  const node = document.querySelector('.markdown-panes');
  let f = node?.[Object.keys(node).find(k => k.startsWith('__reactFiber$'))];
  while (f && !f.memoizedProps?.store?.getState) f = f.return;
  if (!f) throw new Error('No workspace store on editor ancestry');
  const { draft, session } = f.memoizedProps.store.getState();
  return { source: draft.content.source, session: session.sessionId, version: session.localVersion, revision: session.baseRevision };
}), rows: await stored() });
const button = (label, root = 'body') => run((label, root) => {
  const b = [...document.querySelector(root).querySelectorAll('button')].find(b => b.getClientRects().length && (b.getAttribute('aria-label') ?? b.textContent.trim()) === label);
  if (!b) throw new Error(`Missing visible button ${label}`);
  b.click();
}, label, root);
const mode = async (label, name) => {
  await button(label, '.markdown-display-modes');
  await wait(name, () => run(name => document.querySelector('.markdown-panes')?.dataset.mode === name, name));
};
const click = async (sel, index = 0) => {
  const point = await wait(sel, () => run((sel, index) => {
    const el = [...document.querySelectorAll(sel)].filter(e => e.getClientRects().length)[index];
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 };
  }, sel, index));
  await call('Input.dispatchMouseEvent', { type:'mouseMoved', ...point });
  await call('Input.dispatchMouseEvent', { type:'mousePressed', ...point, button:'left', buttons:1, clickCount:1 });
  await call('Input.dispatchMouseEvent', { type:'mouseReleased', ...point, button:'left', clickCount:1 });
};
const key = async (key, vk) => {
  for (const type of ['keyDown','keyUp']) await call('Input.dispatchKeyEvent',{ type,key,code:key,windowsVirtualKeyCode:vk });
};
const trigger = '.markdown-preview .preview-formula-trigger';
const popup = '.formula-utils-bubble-container';
const group = { latex:'code', mathml:'word', png:'img', jpg:'img', svg:'img', svgcode:'code' };
const open = async (index, format) => {
  await click(trigger, index);
  await click(`${popup} .formula-utils-${group[format]} > button`);
};
const output = format => click(`${popup} button[data-name="${format}"]`);
const feedback = text => wait(text, () => run(text => [...document.querySelectorAll('.preview-formula-feedback')].some(e => e.textContent.includes(text)), text));
const dismissed = () => wait('closed formula popup', () => run(sel => !document.querySelector(sel), popup));
const getClipboard = () => Buffer.from(ps('$v = Get-Clipboard -Raw; [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes([string]$v))'), 'base64').toString();
const seedClipboard = () => ps("Set-Clipboard -Value 'R04 synthetic clipboard sentinel'");
async function clipboardCheck(index, format, tex, name) {
  const baseline = getClipboard();
  await open(index, format);
  await shot(`${name}-menu`);
  await output(format);
  await dismissed();
  const text = getClipboard();
  assert.notEqual(text, baseline);
  const formats = ps('Add-Type -AssemblyName System.Windows.Forms; [Windows.Forms.Clipboard]::GetDataObject().GetFormats($false)').split(/\r?\n/u);
  assert.ok(formats.includes('UnicodeText'), 'Windows clipboard must expose native Unicode text');
  assert.ok(!formats.some(format => /html|mathml|bitmap|^png$|image/iu.test(format)), 'unexpected rich clipboard format');
  writeFileSync(path.join(evidence, name + '-windows-formats.json'), JSON.stringify(formats, null, 2));
  if (format === 'latex') assert.equal(text, tex);
  else {
    const math = await run(xml => {
      const doc = new DOMParser().parseFromString(xml, 'application/xml');
      const root = doc.documentElement, ns = 'http://www.w3.org/1998/Math/MathML';
      return { name:root.localName, ns:root.namespaceURI, display:root.getAttribute('display'),
        tex:root.getElementsByTagNameNS(ns, 'annotation')[0]?.textContent,
        content:[...root.getElementsByTagNameNS(ns, 'mn')].map(n => n.textContent),
        variables:[...root.getElementsByTagNameNS(ns, 'mi')].map(n => n.textContent),
        operators:[...root.getElementsByTagNameNS(ns, 'mo')].map(n => n.textContent),
        fraction:root.getElementsByTagNameNS(ns, 'mfrac').length, superscript:root.getElementsByTagNameNS(ns, 'msup').length };
    }, text);
    assert.deepEqual(math, { name:'math', ns:'http://www.w3.org/1998/Math/MathML', display:index === 2 ? 'block' : null, tex,
      content:index === 2 ? ['1','2'] : ['2','1'], variables:index === 2 ? [] : ['x'], operators:index === 2 ? [] : ['+'],
      fraction:index === 2 ? 1 : 0, superscript:index === 2 ? 0 : 1 });
  }
  writeFileSync(path.join(evidence, `${name}.${format === 'mathml' ? 'xml' : 'txt'}`), text);
  mark(`${name}: read actual Windows clipboard`);
}
const pin = path.join(evidence, 'baseline.json');
try {
  await call('Runtime.enable');
  const identity = await run(() => window.__TAURI_INTERNALS__.invoke('draft_recovery_environment'));
  assert.equal(identity.appId, id);
  assert.equal(identity.pid, Number(pid));
  assert.equal(path.normalize(identity.database).toLowerCase(), path.join(process.env.APPDATA, id, 'mosaicmind.db').toLowerCase());
  if (phase === 'seed' || phase === 'seed-empty-resume' || (svgScenario && phase === 'seed-saved-resume')) {
    if (phase === 'seed-saved-resume') {
      const rows = await stored();
      assert.equal(rows.length, 1);
      assert.equal(JSON.parse(rows[0].content_json).source, source);
    } else if (phase === 'seed') {
      assert.deepEqual(await stored(), [], 'refusing a non-empty SQLite library');
      await button('新建笔记');
    } else {
      const rows = await stored();
      assert.equal(rows.length, 1);
      assert.equal(JSON.parse(rows[0].content_json).source, '');
    }
    await wait('editor', () => run(() => !!document.querySelector('.cm-content')));
    if (phase !== 'seed-saved-resume') {
      await mode('源码', 'source');
      await click('.cm-line');
      await run(() => {
        const v = document.querySelector('.cm-content').cmTile.root.view;
        v.dispatch({ selection: { anchor:0 } });
        (v.dom.querySelector('.markdown-native-input') ?? v.contentDOM).focus();
      });
      await wait('foreground source input', () => run(() => document.hasFocus() && !!document.activeElement.closest('.cm-editor')));
      await call('Input.insertText', { text:source });
      await wait('exact synthetic row', async () => { const s = await stored(); return s.length === 1 && JSON.parse(s[0].content_json).source === source; });
    }
    await mode('分栏', 'split');
    await wait('published save revision', async () => {
      const current = await snapshot();
      return current.draft.revision === current.rows[0].revision;
    });
    const before = await snapshot();
    assert.equal(before.draft.source, source);
    assert.equal(before.draft.revision, before.rows[0].revision);
    writeFileSync(pin, JSON.stringify(before, null, 2));
    writeFileSync(path.join(evidence, 'identity.json'), JSON.stringify({ identity, actualHash, started, profileCommand }, null, 2));
    mark('fresh isolated SQLite library seeded with one exact synthetic note');
  } else {
    const before = JSON.parse(readFileSync(pin, 'utf8'));
    assert.equal(before.draft.source, source);
    assert.deepEqual(await snapshot(), before);
    const [view, action, target] = phase.split('-');
    assert.ok(['split', 'preview'].includes(view));
    await mode(view === 'split' ? '分栏' : '阅读预览', view);
    if (!externalVideo) await wait('four preview formulas', () => run(sel => document.querySelectorAll(sel).length === 4, trigger));
    await key('Escape', 27);
    await dismissed();
    if (externalVideo && action === 'remote') {
      await verifyExternalVideo({ run, click, key, wait, shot, mark });
    } else if (svgScenario && action === 'vector') {
      seedClipboard();
      await open(1, 'svgcode');
      await shot(`${view}-svgcode-menu`);
      await output('svgcode');
      await dismissed();
      const svg = getClipboard();
      assert.match(svg, /^<svg\b/u);
      assert.ok((svg.match(/<path\b/gu) ?? []).length > 18);
      assert.doesNotMatch(svg, /<text\b|<image\b|font-family|龘/u);
      const formats = ps('Add-Type -AssemblyName System.Windows.Forms; [Windows.Forms.Clipboard]::GetDataObject().GetFormats($false)').split(/\r?\n/u);
      assert.ok(formats.includes('UnicodeText'));
      writeFileSync(path.join(evidence, `${view}-svg-clipboard.svg`), svg);
      await open(2, 'svgcode');
      await output('svgcode');
      await feedback('U+20BB7');
      assert.equal(getClipboard(), svg);
      await shot(`${view}-svg-missing`);
      await key('Escape', 27);
      await dismissed();
      if (view === 'split') {
        await open(1, 'svg');
        await shot('split-svg-download-menu');
        await output('svg');
        await feedback('已请求下载便携 SVG');
        await dismissed();
      }
      mark(`${view}: Windows UnicodeText contains portable SVG; missing glyph preserves prior contents`);
    } else if (action === 'clipboard') {
      seedClipboard();
      await clipboardCheck(0, 'latex', inlineLatex, `${view}-inline-latex`);
      await clipboardCheck(2, 'latex', blockLatex, `${view}-block-latex`);
      await clipboardCheck(0, 'mathml', inlineLatex, `${view}-inline-mathml`);
      await clipboardCheck(2, 'mathml', blockLatex, `${view}-block-mathml`);
      await open(3, 'mathml');
      await output('mathml');
      await feedback('MathML 复制失败');
      assert.equal(getClipboard(), readFileSync(path.join(evidence, `${view}-block-mathml.xml`), 'utf8'));
      await shot(`${view}-invalid-mathml`);
      await key('Escape', 27);
      await dismissed();
      assert.equal(await run(sel => [...document.querySelectorAll(sel)].indexOf(document.activeElement), trigger), 3);
      mark(`${view}: invalid MathML keeps clipboard and Esc restores the exact trigger`);
    } else if (['png', 'jpg'].includes(action)) {
      assert.ok(['inline', 'block', 'invalid'].includes(target));
      const index = { inline:0, block:2, invalid:3 }[target];
      await open(index, action);
      await shot(`${phase}-menu`);
      await output(action);
      if (target === 'invalid') { await feedback('图片生成失败'); await shot(`${phase}-error`); await key('Escape', 27); }
      else await feedback('已请求下载公式图片');
      await dismissed();
      mark(`${phase}: ${target === 'invalid' ? 'invalid formula rejected' : 'download requested (disk checked separately)'}`);
    } else if (action === 'cancel') {
      const clip = getClipboard();
      await run(() => {
        const original = HTMLCanvasElement.prototype.toBlob;
        HTMLCanvasElement.prototype.toBlob = function(callback, ...args) {
          return original.call(this, blob => { window.r04Release = () => callback(blob); }, ...args);
        };
        window.r04Restore = () => { HTMLCanvasElement.prototype.toBlob = original; delete window.r04Restore; };
      });
      try {
        await open(0, 'png'); await output('png');
        await wait('image encoded but not delivered', () => run(() => !!window.r04Release));
        await shot(`${view}-cancel-pending`);
        await key('Escape', 27); await dismissed();
        await open(2, 'mathml');
        await run(() => { window.r04Release(); delete window.r04Release; });
        await sleep(500);
        assert.equal(getClipboard(), clip);
        assert.equal(await run((popup, trigger) => document.querySelector(popup)?.id === document.querySelectorAll(trigger)[2].getAttribute('aria-controls'), popup, trigger), true);
        await shot(`${view}-cancel-other-formula-still-open`);
        await key('Escape', 27); await dismissed();
        mark(`${view}: canceled in-flight PNG cannot close or retarget the next formula, or change clipboard`);
      } finally { await run(() => window.r04Restore?.()); }
    } else throw new Error(`Unknown phase ${phase}`);
    await sleep(850);
    const after = await snapshot();
    assert.deepEqual(after, before);
    writeFileSync(path.join(evidence, `${phase}-state.json`), JSON.stringify(after, null, 2));
    mark(`${phase}: exact draft source, session, local version and SQLite row/revision unchanged`);
  }
  assert.deepEqual(errors, []);
} finally {
  writeFileSync(path.join(evidence, `${phase}-result.json`), JSON.stringify({ checks, errors }, null, 2));
  ws.close();
}
