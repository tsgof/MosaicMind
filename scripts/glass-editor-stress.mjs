import fs from 'node:fs';
import path from 'node:path';
import { glassPixels, materialCapture } from './glass-pixels.mjs';

// Extra matrix uses the real renderer; only explicitly scoped native image bytes
// and the synthetic settings persistence port belong to the browser fixture.
export async function glassEditorStress(page, check, out) {
  const a = name => page.getByRole('button', { name, exact: true });
  const settle = () => page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
  const setMode = async mode => { await page.evaluate(async mode => {
    const a = window.editorAcceptance, s = a.settings.getState();
    const response = await a.mcp.handle({ jsonrpc: '2.0', id: crypto.randomUUID(), method: 'tools/call', params: { name: 'markdown_reading_enhancement_v3', arguments: {
      action: 'change', operationId: crypto.randomUUID(), sessionId: s.sessionId, expectedVersion: s.version, patch: { kind: 'mode', mode } } } });
    if (response.result.structuredContent.state !== 'applied') throw Error('Mode failed');
  }, mode); await settle(); };
  const metrics = [];
  await page.setViewportSize({ width: 1440, height: 1000 });
  for (const color of ['#777777', '#d6214e', '#edf5f2']) {
    await page.evaluate(async textColor => { const s = window.editorAcceptance.settings; await s.getState().change({ textColor }); }, color); await settle();
    const bytes = await materialCapture(page, out, `custom-${color.slice(1)}`);
    const fg = color.slice(1).match(/../g).map(c => parseInt(c, 16)), m = await glassPixels(page, bytes, null, fg); metrics.push({ color, ...m });
    check(`custom ${color}: foreground remains unchanged and interior contrast >=4.5`, m.regions.every(r => r.min >= 4.5) && await page.locator('.markdown-preview-body').evaluate(n => getComputedStyle(n).color) === `rgb(${fg.join(', ')})`);
  }
  await page.evaluate(async () => { const s = window.editorAcceptance.settings; await s.getState().change({ textColor: null }); });
  for (const saturation of [0, 200]) for (const brightness of [30, 150]) {
    await page.evaluate(async values => { const s = window.editorAcceptance.settings; await s.getState().change({ backdrop: { ...s.getState().value.backdrop, ...values } }); }, { saturation, brightness }); await settle();
    const bytes = await materialCapture(page, out, `adjustment-${saturation}-${brightness}`), m = await glassPixels(page, bytes, null, [23, 37, 34]); metrics.push({ saturation, brightness, ...m });
    check(`saturation ${saturation}/brightness ${brightness}: actual background remains readable`, m.regions.every(r => r.min >= 4.5));
  }
  const latest = await page.evaluate(async () => {
    const s = window.editorAcceptance.settings, base = s.getState().value.backdrop;
    const image = color => { const c = document.createElement('canvas'); c.width = 400; c.height = 300; const x = c.getContext('2d'); x.fillStyle = color; x.fillRect(0, 0, 400, 300); return c.toDataURL(); };
    const old = image('#ff0000'), latest = image('#0000ff'), decode = Image.prototype.decode;
    Image.prototype.decode = async function () { await decode.call(this); if (this.src === old) await new Promise(r => setTimeout(r, 200)); };
    try {
      await s.getState().change({ backdrop: { ...base, image: old, saturation: 100, brightness: 100 } });
      await new Promise(r => requestAnimationFrame(r));
      await s.getState().change({ backdrop: { ...base, image: latest, saturation: 100, brightness: 100 } });
      await new Promise(r => setTimeout(r, 300));
      return { source: s.getState().value.backdrop.image, latest };
    } finally { Image.prototype.decode = decode; }
  }); await settle();
  const finalBlue = await materialCapture(page, out, 'rapid-latest'), blue = await glassPixels(page, finalBlue, null, [23, 37, 34]);
  check('rapid delayed old decode cannot overwrite the latest image material', latest.source === latest.latest && blue.regions.every(r => r.min >= 4.5 && r.blur === 0 && r.mean[2] > r.mean[0]));
  const fallback = await page.evaluate(async () => {
    const s = window.editorAcceptance.settings, base = s.getState().value.backdrop;
    const image = new Image(); image.src = base.image; await image.decode();
    const c = document.createElement('canvas'); c.width = 400; c.height = 300; const x = c.getContext('2d'); x.drawImage(image, 0, 0, 400, 300); x.fillStyle = '#24ac28'; x.fillRect(0, 0, 80, 100);
    const failed = c.toDataURL(), decode = Image.prototype.decode;
    Image.prototype.decode = async function () { if (this.src === failed) throw Error('synthetic thumbnail failure'); return decode.call(this); };
    try { await s.getState().change({ backdrop: { ...base, image: failed } }); await new Promise(r => setTimeout(r, 100));
      return document.querySelector('.markdown-adaptive-glass').dataset.status;
    } finally { Image.prototype.decode = decode; }
  });
  check('sampling failure clears previous material and uses opaque readable fallback', fallback === 'fallback' && await page.locator('.markdown-adaptive-glass > span:not([hidden])').evaluateAll(nodes => nodes.every(n => n.dataset.opacity === '1' && n.dataset.blur === '0')));
  await page.evaluate(() => window.glassPersistence.fail = true);
  await setMode('off');
  check('real settings error is visible and off paint has applied', await page.getByRole('alert').filter({ hasText: '外观设置保存失败' }).isVisible() && await page.locator('.markdown-adaptive-glass').count() === 0);
  await page.evaluate(() => window.glassPersistence.fail = false); await a('重试保存外观').click();
  await page.getByRole('alert').filter({ hasText: '外观设置保存失败' }).waitFor({ state: 'detached' });
  await setMode('glass');
  check('explicit retry clears the real error and latest mode persists', await page.evaluate(() => window.glassPersistence.saved.readingEnhancement.mode === 'glass'));
  // Scope image byte reads to this exact synthetic note and the two fixture IDs.
  await a('源码').click();
  await page.evaluate(() => {
    const a = window.editorAcceptance, session = a.store.getState().session, ids = [crypto.randomUUID(), crypto.randomUUID()];
    const bytes = transparent => { const c = document.createElement('canvas'); c.width = 160; c.height = 80; const x = c.getContext('2d');
      if (!transparent) { x.fillStyle = '#187a3e'; x.fillRect(0, 0, 160, 80); }
      x.fillStyle = '#e45525'; x.fillRect(20, 20, 100, 40); return [...Uint8Array.from(atob(c.toDataURL().split(',')[1]), c => c.charCodeAt(0))]; };
    const fixtures = ids.map((id, i) => ({ id, bytes: bytes(i === 1) }));
    window.__TAURI_INTERNALS__ = { invoke: async (command, args) => { const f = fixtures.find(f => f.id === args.id);
      if (command !== 'read_document_resource' || args.noteId !== session.noteId || !f) throw Error('Synthetic resource scope denied'); return { bytes: f.bytes, mime: 'image/png', name: '合成插图.png' }; } };
    const source = `# 清晰插图\n\n![不透明](mosaicmind-resource:${ids[0]})\n\n![透明](mosaicmind-resource:${ids[1]})\n\n正文与透明插图核心清晰。`;
    const v = a.view(); v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: source } });
  });
  await a('阅读预览').click();
  await page.locator('.markdown-preview-body img').first().waitFor();
  for (const img of await page.locator('.markdown-preview-body img').all()) await img.evaluate(n => n.decode());
  await setMode('off'); const original = await page.locator('.markdown-document').screenshot(); fs.writeFileSync(path.join(out, 'illustrations-off.png'), original);
  await setMode('glass'); const material = await page.locator('.markdown-document').screenshot(); fs.writeFileSync(path.join(out, 'illustrations-glass.png'), material);
  const exact = await page.evaluate(async ({ before, after }) => {
    const read = async b64 => { const i = new Image(); i.src = 'data:image/png;base64,' + b64; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const x = c.getContext('2d'); x.drawImage(i, 0, 0); return { data: x.getImageData(0, 0, c.width, c.height).data, width: c.width }; };
    const x = await read(before), y = await read(after), origin = document.querySelector('.markdown-document').getBoundingClientRect();
    return [...document.querySelectorAll('.markdown-preview-body img')].map((img, i) => {
      const r = img.getBoundingClientRect(); let count = 0, changed = 0;
      // Transparent image: compare only its opaque orange rectangle, not the
      // intentionally changing background seen through transparent pixels.
      for (let a = Math.ceil(r.left - origin.left + (i ? 22 : 2)); a < Math.floor(r.right - origin.left - (i ? 42 : 2)); a++) for (let b = Math.ceil(r.top - origin.top + (i ? 22 : 2)); b < Math.floor(r.bottom - origin.top - (i ? 22 : 2)); b++) {
        const k = (b * x.width + a) * 4; count++; if ([0, 1, 2].some(c => x.data[k + c] !== y.data[k + c])) changed++;
      } return { count, changed };
    });
  }, { before: original.toString('base64'), after: material.toString('base64') });
  metrics.push({ illustrations: exact }); check('opaque illustration and transparent illustration opaque pixels remain exact', exact.length === 2 && exact.every(i => i.count > 1000 && i.changed === 0));
  await a('源码').click();
  const baseline = '撤销链基线';
  await page.evaluate(source => {
    const view = window.editorAcceptance.view();
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: source }, selection: { anchor: source.length } });
  }, baseline);
  const textarea = page.locator('.markdown-native-input');
  const source = () => page.evaluate(() => window.editorAcceptance.view().state.doc.toString());
  await textarea.focus(); await page.waitForTimeout(600); await textarea.press('z');
  const typed = await source();
  await setMode('off'); await setMode('glass'); await textarea.focus(); await textarea.press('Control+z');
  const undone = await source();
  fs.writeFileSync(path.join(out, 'undo-diagnostic.json'), JSON.stringify({ typed, undone }, null, 2));
  check('same original source undo survives glass mode changes', typed === baseline + 'z' && undone === baseline);
  await textarea.press('Control+y'); check('redo restores the original source change', await source() === baseline + 'z');
  fs.writeFileSync(path.join(out, 'stress-pixels.json'), JSON.stringify(metrics, null, 2));
}

export async function glassPerformance(page, check, out) {
  await page.evaluate(() => {
    window.glassNotices = [];
    let previous = '';
    new MutationObserver(() => {
      const next = document.querySelector('.markdown-notice')?.textContent ?? '';
      if (next !== previous) { previous = next; window.glassNotices.push(next); }
    }).observe(document.querySelector('.cherry-markdown-panel'), { subtree: true, childList: true, characterData: true });
  });
  const results = [], button = name => page.getByRole('button', { name, exact: true });
  await button('源码').click();
  const long = Array.from({ length: 900 }, (_, i) => `第 ${i} 段。${'同文档同背景输入与滚动性能。'.repeat(9)}`).join('\n\n');
  await page.locator('.markdown-native-input').fill(long); await page.waitForTimeout(1000);
  for (const mode of ['off', 'glass', 'off', 'glass']) {
    await page.evaluate(async mode => { const s = window.editorAcceptance.settings; await s.getState().change({ readingEnhancement: { ...s.getState().value.readingEnhancement, mode } }); }, mode);
    await page.waitForTimeout(250);
    const start = await page.evaluate(() => ({ samples: window.glassProbe.samples.length, solves: window.glassProbe.solves.length }));
    const idleStart = await page.evaluate(() => performance.now()); await page.waitForTimeout(1500);
    const idle = await page.evaluate(start => ({ elapsed: performance.now(), samples: window.glassProbe.samples.length - start.samples, solves: window.glassProbe.solves.length - start.solves }), start);
    check(`${mode}: stationary background produces no idle sampling/solving`, idle.samples === 0 && idle.solves === 0);
    const input = [];
    for (let i = 0; i < 12; i++) {
      await page.evaluate(() => {
        const n = document.querySelector('.markdown-native-input'); n.focus();
        window.glassInput = new Promise(resolve => { let began;
          n.addEventListener('keydown', () => began = performance.now(), { once: true });
          n.addEventListener('input', () => { const received = performance.now(); requestAnimationFrame(() => requestAnimationFrame(() => resolve({ inputEvent: received - began, twoFrames: performance.now() - began }))); }, { once: true }); });
      });
      await page.keyboard.press('x'); input.push(await page.evaluate(() => window.glassInput));
    }
    const afterInput = await page.evaluate(() => ({ samples: window.glassProbe.samples.length, solves: window.glassProbe.solves.length }));
    const scroll = await page.evaluate(async () => {
      const n = document.querySelector('.markdown-native-input'), values = [], frameIntervals = []; let last = performance.now();
      for (let i = 0; i < 90; i++) { const started = performance.now(); n.scrollTop = i % 2 ? i * 100 : i * 115; values.push(performance.now() - started);
        await new Promise(requestAnimationFrame); const now = performance.now(); frameIntervals.push(now - last); last = now; }
      return { synchronousScroll: values, frameIntervals };
    });
    const counts = await page.evaluate(start => ({ samples: window.glassProbe.samples.length - start.samples, solves: window.glassProbe.solves.length - start.solves }), start);
    if (counts.samples || counts.solves) fs.writeFileSync(path.join(out, 'resample-diagnostic.json'), JSON.stringify({ mode, start, afterInput, counts, notices: await page.evaluate(() => window.glassNotices) }, null, 2));
    check(`${mode}: long input and continuous scroll do not resample static background`, counts.samples === 0 && counts.solves === 0);
    results.push({ mode, documentUTF16: long.length, idle: { ...idle, elapsed: idle.elapsed - idleStart }, input, scroll });
  }
  const probe = await page.evaluate(() => window.glassProbe);
  const stats = a => { const b = [...a].sort((a, b) => a - b); return { n: a.length, p50: b[Math.floor(b.length * .5)], p95: b[Math.min(b.length - 1, Math.floor(b.length * .95))], max: b.at(-1) }; };
  const summary = results.map(r => ({ mode: r.mode, inputEvent: stats(r.input.map(v => v.inputEvent)), inputTwoFrames: stats(r.input.map(v => v.twoFrames)), scrollSync: stats(r.scroll.synchronousScroll), frameInterval: stats(r.scroll.frameIntervals) }));
  fs.writeFileSync(path.join(out, 'performance.json'), JSON.stringify({ results, summary, synchronousSampling: stats(probe.samples), synchronousSolver: stats(probe.solves), note: 'Input is trusted keyboard to input event / two rAFs. rAF includes scheduling and is not GPU completion. No claim of GPU latency, sustained 60fps or long-term leak freedom.' }, null, 2));
}
