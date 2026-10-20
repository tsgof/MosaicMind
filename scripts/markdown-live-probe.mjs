// Guarded Release runner only. Fixture transactions are not latency samples.
import fs from 'node:fs';
import path from 'node:path';
import { prepareResourceFixtures } from './markdown-t8-smoke.mjs';

export async function liveProbe(c) {
  const { out, appId, pid, call, evaluate, until, invoke, sql, editor, open, click, button: clickButton, key, saved, save, wait, events: cdpEvents } = c;
  const button = async label => { await until(`[...document.querySelectorAll('button')].some(b=>b.textContent===${JSON.stringify(label)}&&!b.disabled)`); await clickButton(label); };
  if (!/^com\.mosaicmind\.releasesmoke\.markdown20261018\.t12\.source\d{14}$/.test(appId)) throw Error('Live probe needs independent resource-enabled identity');
  const identity = await invoke('draft_recovery_environment');
  if (identity.appId !== appId || identity.pid !== pid || path.resolve(identity.database).toLowerCase() !== path.resolve(process.env.APPDATA, appId, 'mosaicmind.db').toLowerCase()) throw Error('Live identity mismatch');
  const result = { environment: { appId, pid, clock: 'renderer performance.now; host beforeinput to second rAF; nearest-rank', input: 'CDP ASCII keyDown/up; not IME or photon latency', local: 'projection build only; excludes CM parse/layout; distinct from full preview', sizes: '10k/100k code points; 1 MiB exact UTF-8 bytes', startedAt: new Date().toISOString() }, checks: [], samples: [], failures: [] };
  const check = (name, pass) => { result.checks.push({ name, pass: !!pass }); save('live-progress', result); if (!pass) throw Error(name); };
  const frames = () => evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');
  const chooseChannel = async value => {
    await click('编辑外观'); await evaluate(`(()=>{const s=document.querySelector('select[aria-label="正文输入方式"]');s.value=${JSON.stringify(value)};s.dispatchEvent(new Event('change',{bubbles:true}))})()`); await click('编辑外观'); await frames();
  };
  const replace = source => evaluate(`${editor}.dispatch({changes:{from:0,to:${editor}.state.doc.length,insert:${JSON.stringify(source)}},selection:{anchor:0}})`);
  try {
    await open('T13-small'); const original = await evaluate(`${editor}.state.doc.toString()`);
    await chooseChannel('standard'); await button('即时编辑');
    prepareResourceFixtures(out);
    const resource = JSON.parse(fs.readFileSync(path.join(out, 'resource-fixtures.json'))).files.find(f => f.relative === '中文 🧩 [图] &()#.png');
    fs.writeFileSync(path.join(out, 'resource-pick.json'), JSON.stringify([resource.filename]));
    await click('插入当前文档资源'); await button('确认准备资源'); await until(`document.querySelectorAll('.resource-dialog [data-resource-status="就绪"]').length===1`); await button('插入就绪项到当前光标');
    await until(`!document.querySelector('dialog[open]')`); await saved();
    const note = (await sql("SELECT id FROM notes WHERE title='T13-small'"))[0];
    const id = (await sql('SELECT id FROM document_resource_operations WHERE note_id=? AND mime=?', [note.id, 'image/png']))[0].id;
    const behavior = `\uFEFF# 即时 **标题** 🧩 e\u0301  \n\n正文 *斜体* ~~删除~~ [链接](https://example.com)\n\n- [ ] 第一\n- [X] 第二\n\n> 引用\n> - 嵌套\n\n\`\`\`ts\nconst text = '**不解释**';\n\`\`\`\n\n| 表 | 值 |\n| --- | --- |\n| 甲 | 乙 |\n\n![受管图](mosaicmind-resource:${id})\n\n*未完成\n\n`;
    await replace(behavior); await evaluate(`window.__liveView=${editor};${editor}.dispatch({selection:{anchor:${editor}.state.doc.length}})`); await frames();
    check('GFM checkbox and styles drawn', await evaluate(`!!document.querySelector('.cm-live-task')&&!!document.querySelector('.cm-live-strong')`));
    // The preceding soak can leave this same EditorView scrolled to the end.
    // Source replacement preserves scroll by contract; make the click visible.
    await evaluate(`document.querySelector('.cm-live-task').scrollIntoView({block:'center'})`); await frames();
    const box = await evaluate(`(()=>{const r=document.querySelector('.cm-live-task').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
    for (const type of ['mousePressed', 'mouseReleased']) await call('Input.dispatchMouseEvent', { type, ...box, button: 'left', clickCount: 1 });
    check('host mouse toggles exactly first task', await evaluate(`${editor}.state.doc.toString()`) === behavior.replace('[ ]', '[x]'));
    await evaluate(`${editor}.focus()`); await key('z', 'KeyZ', 90, 2);
    check('one task undo restores source', await evaluate(`${editor}.state.doc.toString()`) === behavior);
    await evaluate(`document.querySelectorAll('.cm-live-task')[1].focus()`); await key(' ', 'Space', 32);
    check('keyboard task activation uses the same transaction', await evaluate(`${editor}.state.doc.toString()`) === behavior.replace('[X]', '[ ]'));
    await key('z', 'KeyZ', 90, 2); check('keyboard undo from widget restores source', await evaluate(`${editor}.state.doc.toString()`) === behavior);
    await evaluate(`${editor}.scrollDOM.scrollTop=0`); await frames();
    fs.writeFileSync(path.join(out, 'live-behavior.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
    await click('切换浅色主题'); await frames();
    fs.writeFileSync(path.join(out, 'live-light.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
    await call('Emulation.setDeviceMetricsOverride', { width: 760, height: 560, deviceScaleFactor: 1, mobile: false }); await frames();
    fs.writeFileSync(path.join(out, 'live-compact.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
    await call('Emulation.clearDeviceMetricsOverride'); await click('切换深色主题'); await frames();
    for (const mode of ['源码', '分栏', '即时编辑', '阅读预览', '即时编辑']) { await button(mode); await frames(); check(`same editor through ${mode}`, await evaluate(`${editor}===window.__liveView`)); }
    await evaluate(`${editor}.dispatch({selection:{anchor:${behavior.indexOf('第二') + 2},head:3}})`); await frames();
    check('cross-block selection exposes syntax without edits', await evaluate(`${editor}.state.doc.toString()`) === behavior && await evaluate(`document.querySelector('.cm-content').textContent.includes('[ ]')`));
    await evaluate(`${editor}.dispatch({selection:{anchor:${editor}.state.doc.length}});${editor}.scrollDOM.scrollTop=1e9`); await frames();
    await until(`document.querySelector('.cm-live-image img')?.naturalWidth>0`);
    await evaluate(`document.querySelector('.cm-live-image button').click()`); await frames();
    check('authorized image enters original source', await evaluate(`${editor}.state.doc.toString()`) === behavior && await evaluate(`document.querySelector('.cm-content').textContent.includes('![受管图]')`));
    await chooseChannel('compatible');
    check('compatible entry keeps textarea and explicit boundary', await evaluate(`!!document.querySelector('.markdown-native-input')&&document.querySelector('.markdown-panel').textContent.includes('兼容输入当前以源码编辑')`));
    await chooseChannel('standard');
    const shapes = {
      mixed: '中文与 English 🧩 e\u0301 **加粗** 和 *斜体*。  \n\n', headings: '# 标题\n\n短段落。\n\n## 下节\n\n短。\n\n',
      listQuote: '- 条目 **保留**\n  - 子项\n- [ ] 任务\n\n> 引用\n>> 嵌套 *内容*\n\n', paragraph: '超长段落中文 English 🧩 e\u0301 ',
      fence: 'const text = "中文 🧩 e\u0301"; // code\n', tableImage: `| 表 | 值 |\n| --- | ---: |\n| 中文 | 12 |\n\n![图](mosaicmind-resource:${id})\n\n`,
      incomplete: '**未闭合 _ [文字](unknown:保持)\n\n~~~未完成围栏\n内容 🧩 e\u0301\n',
      longSyntax: '超长正文 🧩 e\u0301 **加粗** 与 *强调* ~~删除~~ 和 `代码`。 ',
      longLink: '超长链接正文 [文字](https://example.com/a_(b)) 与 www.example.com 和 中文 🧩 e\u0301。 ',
      longIncomplete: '超长未完成正文 🧩 e\u0301 中文 English '.repeat(200) + '**未闭合 [链接](https://example.com/',
    };
    for (const size of [10_000, 100_000, 1_048_576]) for (const [shape, unit] of Object.entries(shapes)) {
      if (process.argv.includes('--telemetry-check') && (size !== 1_048_576 || !['headings','longLink'].includes(shape))) continue;
      if (shape.startsWith('long') && size !== 1_048_576) continue;
      const suffix = shape === 'fence' ? '\n```' : '';
      let text = (shape === 'fence' ? '```ts\n' : '') + unit.repeat(Math.ceil(size / unit.length) + 2);
      if (size === 1_048_576) {
        const bytes = Buffer.from(text); let end = size - Buffer.byteLength(suffix);
        while (end > 0 && (bytes[end] & 0xc0) === 0x80) end--;
        text = bytes.subarray(0, end).toString() + suffix; text += ' '.repeat(size - Buffer.byteLength(text));
      } else text = [...text].slice(0, size - [...suffix].length).join('') + suffix;
      const groupStarted = await evaluate("performance.now()");
      await replace(text); await evaluate(`${editor}.dispatch({selection:{anchor:20}});${editor}.focus()`); await frames(); await wait(80);
      const startIndex = await evaluate('__t13.samples.length'), workerIndex = await evaluate('__t13.workers.length'), local = [], positions = [];
      const traceIndex = cdpEvents.length;
      if (shape === 'paragraph' || shape.startsWith('long')) {
        await call('Tracing.start', { categories: 'devtools.timeline,blink.user_timing', transferMode: 'ReturnAsStream' });
        await call('Profiler.enable'); await call('Profiler.start');
      }
      for (let n = 0; n < 24; n++) {
        if (n === 12) await evaluate(`${editor}.dispatch({selection:{anchor:${editor}.state.doc.length}});${editor}.focus()`);
        await key('x', 'KeyX', 88); await frames(); local.push(await evaluate(`+(${editor}.dom.dataset.liveUpdateMs??0)`)); positions.push(n < 12 ? 'near-start' : 'end'); await wait(12);
      }
      if (shape === 'paragraph' || shape.startsWith('long')) {
        save(`live-${shape}-${size}-cpu`, (await call('Profiler.stop')).profile); await call('Profiler.disable');
        await call('Tracing.end'); let complete;
        for (let i = 0; i < 400 && !complete; i++) { complete = cdpEvents.slice(traceIndex).find(e => e.method === 'Tracing.tracingComplete'); if (!complete) await wait(25); }
        if (!complete?.params.stream) throw Error('Missing paragraph layout trace');
        let trace = '', part;
        do { part = await call('IO.read', { handle: complete.params.stream }); trace += part.base64Encoded ? Buffer.from(part.data, 'base64').toString() : part.data; } while (!part.eof);
        await call('IO.close', { handle: complete.params.stream });
        fs.writeFileSync(path.join(out, `live-${shape}-${size}-timeline.json`), trace);
      }
      await saved(); await until(`document.querySelector('.markdown-preview')?.getAttribute('aria-busy')==='false'`); await frames();
      const events = await evaluate(`__t13.samples.slice(${startIndex})`);
      check(`${size}/${shape} all edits reached state/frame`, events.length === 24 && events.every(e => e.visible && e.frame));
      result.samples.push({ size, shape, fixture: { codePoints: [...text].length, utf16: text.length, utf8: Buffer.byteLength(text) }, events, projectionBuildMs: local, positions,
        workerTraffic: await evaluate(`__t13.workers.slice(${workerIndex})`), derivedSettle: await evaluate('__t13.previewSettled.at(-1)'),
        dom: await call('Memory.getDOMCounters'), metrics: await call('Performance.getMetrics'), renderer: await evaluate(`({activeElements:document.querySelectorAll('*').length,activeEditorElements:document.querySelectorAll('.cm-editor *').length,decorations:+(${editor}.dom.dataset.liveDecorations??0),widgets:+(${editor}.dom.dataset.liveWidgets??0),liveWorkers:__t13.live,urls:{...__t13.urls},images:document.querySelectorAll('.cm-live-image img').length,heap:performance.memory?.usedJSHeapSize,cache:[...document.querySelectorAll('[data-cache-entries]')].map(n=>({entries:+n.dataset.cacheEntries,bytes:+n.dataset.cacheBytes})),longTasks:__t13.longTasks?.filter(t=>t.start>=${groupStarted})})`),
      });
      if (size >= 100_000) {
        // An independent COMPLETE consumer, with the exact same source and
        // production Worker. Measured after input/hidden analysis; no preview
        // result or local projection is reused for reference/export semantics.
        result.samples.at(-1).completeConsumer = await evaluate(`new Promise((resolve,reject)=>{
          const source=${editor}.state.doc.toString(),start=performance.now(),worker=new Worker(__t13.workerUrl,{type:'module'});
          worker.onmessage=e=>{try{if(e.data.error)throw Error(e.data.error);const decodedAt=performance.now(),analysis=JSON.parse(e.data.analysisJson);resolve({elapsedMs:performance.now()-start,decodeMs:performance.now()-decodedAt,timings:e.data.timings,astChildren:analysis.ast.children.length,targets:analysis.exportTargets.targets.length,utf16:source.length})}catch(error){reject(error)}finally{worker.terminate()}};
          worker.onerror=e=>{worker.terminate();reject(Error(e.message))};
          worker.postMessage({requestId:1,noteId:'synthetic-complete-consumer',localVersion:0,source,purpose:'references'});
        })`);
      }
      save('live-progress', result); console.log('live measured', size, shape);
      if (size === 100_000 && shape === 'headings') {
        const before = await evaluate(`${editor}.lineBlockAtHeight(${editor}.scrollDOM.scrollTop).from`);
        await button('阅读预览'); await frames(); await button('即时编辑'); await frames();
        const after = await evaluate(`${editor}.lineBlockAtHeight(${editor}.scrollDOM.scrollTop).from`);
        result.scrollAnchor = { before, after, difference: after - before };
        check('large reading/live switch keeps a nearby source anchor', Math.abs(after - before) <= 200);
      }
    }
    await replace(original); await saved(); await chooseChannel('auto'); await button('分栏');
    result.endState = await evaluate(`({status:document.querySelector('.statusbar')?.textContent,checkpoint:document.querySelector('[data-checkpoint-status]')?.dataset.checkpointStatus,composition:${editor}.compositionStarted,alerts:[...document.querySelectorAll('[role="alert"]')].map(n=>n.textContent)})`);
    result.longTasks = await evaluate('__t13.longTasks');
    result.finishedAt = new Date().toISOString(); save('live-results', result);
    fs.writeFileSync(path.join(out, 'live-final.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
    return result;
  } catch (error) { result.failures.push({ error: error.stack, at: new Date().toISOString() }); save('live-failed', result); throw error; }
  finally { await evaluate('delete window.__liveView'); }
}
