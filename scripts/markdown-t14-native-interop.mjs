import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import http from 'node:http';

export async function checkNativeInterop({ out, wait, execute, save, check, result, evaluate, until, focus, native, call, saved, invoke, button, openTitle, sql, screenshot }) {
  const token = crypto.randomBytes(10).toString('hex'), externalUrl = `http://127.0.0.1:19821/${token}`, marker = 'T14 Browser ' + token, received = [];
  const server = http.createServer((req, res) => { if (req.url !== '/' + token) { res.writeHead(404).end(); return; } received.push({ at: new Date().toISOString(), method: req.method, url: req.url, userAgent: req.headers['user-agent'] }); res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'" }); res.end(`<!doctype html><meta charset="utf-8"><title>${marker}</title><h1>${marker}</h1><p>Actual external browser destination. Synthetic local fixture.</p>`); });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(19821, '127.0.0.1', resolve); });
  try {
   const linkFile = path.join(out, 'browser-link-clipboard.txt'); fs.writeFileSync(linkFile, `\n[${marker}](${externalUrl})\n`);
   await focus(); if (!await native('paste-text', linkFile, 'os-link-paste')) { await call('Input.insertText', { text: fs.readFileSync(linkFile, 'utf8') }); } await saved();
   await until(`!![...document.querySelectorAll('.markdown-preview [role="link"]')].find(b=>b.textContent===${JSON.stringify(marker)})`);
   await evaluate(`[...document.querySelectorAll('.markdown-preview [role="link"]')].find(b=>b.textContent===${JSON.stringify(marker)}).click()`);
   const start = Date.now(); while (!received.length && Date.now() - start < 15000) await wait(100);
   const r = await execute('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', 'scripts/markdown-t14-external-browser.ps1', '-EvidenceDirectory', out, '-ExpectedUrl', externalUrl, '-Marker', marker], { timeout: 25000 });
   fs.writeFileSync(path.join(out, 'external-browser-ui.log'), r.stdout + r.stderr);
   const ui = JSON.parse(fs.readFileSync(path.join(out, 'external-browser-ui.json'), 'utf8').replace(/^\uFEFF/, ''));
   save('external-browser', { received, ui, appLocation: await evaluate('location.href'), boundary: 'Local HTTP server is the explicit external destination fixture; application UI/Worker remains embedded Release, with no Vite/dev dependency.' });
   check('actual external browser receives legal destination and main WebView stays embedded', received.length > 0 && await evaluate(`location.hostname==='tauri.localhost'`));
   result.externalBrowserUI = ui.passed ? 'passed' : 'pending';
  } finally { await new Promise(resolve => server.close(resolve)); }
  // Explicit legacy setup fixture; SQL prepares the old bare JSON, UI performs the edit.
  const legacyId = crypto.randomUUID(), legacyTitle = 'T14 旧富文本';
  const legacy = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: '旧富文本', marks: [{ type: 'bold' }] }] }] };
  const now = new Date().toISOString();
  await invoke('plugin:sql|execute', { db: 'sqlite:mosaicmind.db', query: 'INSERT INTO notes(id,title,content_json,plain_text,created_at,updated_at) VALUES(?,?,?,?,?,?)', values: [legacyId, legacyTitle, JSON.stringify(legacy), '旧富文本', now, now] });
  await button('我的笔记'); await until(`[...document.querySelectorAll('.note-list-item')].some(b=>b.getAttribute('aria-label')===${JSON.stringify(legacyTitle)})`); await openTitle(legacyTitle);
  await until(`!!document.querySelector('.prose-editor strong')`);
  await evaluate(`(()=>{const e=document.querySelector('.prose-editor');e.focus();const r=document.createRange();r.selectNodeContents(e);r.collapse(false);const s=getSelection();s.removeAllRanges();s.addRange(r)})()`);
  const legacyClip = path.join(out, 'legacy-clipboard.txt'); fs.writeFileSync(legacyClip, '继续编辑 🧩');
  const legacyOS = await native('paste-text', legacyClip, 'os-legacy-edit'); if (!legacyOS) await call('Input.insertText', { text: '继续编辑 🧩' }); await saved();
  const legacyAfter = (await sql('SELECT * FROM notes WHERE id=?', [legacyId]))[0];
  check('old TipTap bare JSON remains editable in its original format with bold (' + (legacyOS ? 'OS clipboard' : 'CDP input') + ')', JSON.parse(legacyAfter.content_json).format === 'tiptap' && legacyAfter.plain_text.includes('继续编辑 🧩') && await evaluate(`!!document.querySelector('.prose-editor strong')`));
  const conversionControls = await evaluate(`[...document.querySelectorAll('button')].filter(b=>/转换.*Markdown|Markdown.*副本/.test(b.textContent+' '+b.getAttribute('aria-label'))).map(b=>b.textContent)`);
  const conversionGap = { id: 'T14-G01', required: true, status: conversionControls.length ? 'pending' : 'failed', scenario: '明确创建 Markdown 副本并保留旧 TipTap', actual: conversionControls.length ? 'An entry exists; confirmation/conversion still needs a dedicated check' : 'Release UI has no conversion/Markdown-copy action; only original TipTap editing is implemented', availableToolbar: await evaluate(`[...document.querySelectorAll('.editor-toolbar button')].map(b=>b.getAttribute('aria-label'))`), originalFixture: legacy, editedRaw: legacyAfter.content_json, boundary: 'Missing pre-existing capability is recorded as a release blocker. T14 does not silently introduce a new serializer or reuse the known lossy legacy converter.' };
  save('legacy-conversion-gap', conversionGap); (result.acceptanceFindings ??= []).push(conversionGap);
  await screenshot('legacy-copy-entry-missing');
}
