// Selection/layout diagnostic in an independently identified synthetic app.
// This clock starts at a renderer dispatch, not beforeinput or a native key.
import path from 'node:path';

export async function selectionProbe(c) {
  const { appId, pid, call, evaluate, invoke, editor, open, click, button, until, saved, save, wait } = c;
  const identity = await invoke('draft_recovery_environment');
  if (identity.appId !== appId || identity.pid !== pid || path.resolve(identity.database).toLowerCase() !== path.resolve(process.env.APPDATA, appId, 'mosaicmind.db').toLowerCase()) throw Error('Selection identity mismatch');
  const result = { clock: 'renderer dispatch start to second rAF; includes scrollIntoView; not beforeinput, native keyboard or photon latency', samples: [], failures: [] };
  await open('T13-1MiB');
  const source = await evaluate(`${editor}.state.doc.toString()`);
  result.fixture = { codePoints: [...source].length, utf16: source.length, utf8: Buffer.byteLength(source) };
  await evaluate(`window.__selectionView=${editor};void(window.__selectionDoc=${editor}.state.doc)`);
  try {
    for (const channel of ['auto', 'standard']) {
      await click('页面与阅读');
      await evaluate(`(()=>{const s=document.querySelector('select[aria-label="正文输入方式"]');s.value=${JSON.stringify(channel)};s.dispatchEvent(new Event('change',{bubbles:true}))})()`);
      await click('页面与阅读');
      for (const mode of ['即时编辑', '分栏']) {
        await button(mode); await until(`document.querySelector('.markdown-preview')?.getAttribute('aria-busy')==='false'`); await saved(); await wait(300);
        const before = await call('Performance.getMetrics'), rows = [];
        for (let n = 0; n < 32; n++) {
          const length = source.length, mid = Math.floor(length / 2);
          const [anchor, head] = [[0, 120], [mid, mid + 120], [length - 120, length], [length, 0]][n % 4];
          const row = await evaluate(`new Promise(resolve=>{const v=${editor},start=performance.now();v.dispatch({selection:{anchor:${anchor},head:${head}},scrollIntoView:true});const syncMs=performance.now()-start;requestAnimationFrame(()=>requestAnimationFrame(()=>{const s=v.state.selection.main,n=v.dom.querySelector('.markdown-native-input');resolve({index:${n},anchor:s.anchor,head:s.head,syncMs,secondRafMs:performance.now()-start,sameView:v===__selectionView,sameDocument:v.state.doc===__selectionDoc,textarea:n?{length:n.value.length,start:n.selectionStart,end:n.selectionEnd}:null,activeElements:document.querySelectorAll('*').length,editorElements:v.dom.querySelectorAll('*').length})}))})`);
          if (row.anchor !== anchor || row.head !== head || !row.sameView || !row.sameDocument) throw Error('Selection changed source or editor identity');
          rows.push(row);
        }
        result.samples.push({ channel, mode, rows, before, after: await call('Performance.getMetrics'), dom: await call('Memory.getDOMCounters') });
        save('selection-progress', result);
      }
    }
    if (await evaluate(`${editor}.state.doc.toString()`) !== source) throw Error('Selection changed original Markdown');
    result.passed = true; save('selection-results', result);
  } catch (error) { result.failures.push(String(error.stack)); save('selection-failed', result); throw error; }
  finally { await evaluate('delete window.__selectionView;delete window.__selectionDoc'); }
}
