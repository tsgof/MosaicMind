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
    check('compatible entry keeps native input with live projection', await evaluate(`!!document.querySelector('.cm-native-live.cm-live-markdown .markdown-native-input')&&!document.querySelector('.markdown-panel').textContent.includes('兼容输入当前以源码编辑')`));
    await replace('# nihao');
    await evaluate(`window.__nativeLiveInput=document.querySelector('.markdown-native-input');${editor}.dispatch({selection:{anchor:${editor}.state.doc.length}});__nativeLiveInput.focus()`);
    await frames();
    save('native-live-enter-before', await evaluate(`({source:${editor}.state.doc.toString(),selection:${editor}.state.selection.toJSON(),native:[__nativeLiveInput.selectionStart,__nativeLiveInput.selectionEnd],active:document.activeElement?.tagName,anchor:document.getSelection()?.anchorNode?.nodeName})`));
    await key('Enter', 'Enter', 13); await frames();
    save('native-live-enter-after', await evaluate(`({source:${editor}.state.doc.toString(),selection:${editor}.state.selection.toJSON(),native:[__nativeLiveInput.selectionStart,__nativeLiveInput.selectionEnd],active:document.activeElement?.tagName,anchor:document.getSelection()?.anchorNode?.nodeName})`));
    check('native heading renders after host Enter', await evaluate(`${editor}.state.doc.toString()==='# nihao\\n'&&document.querySelector('.cm-live-h1')?.textContent==='nihao'&&__nativeLiveInput.value===''&&document.activeElement===__nativeLiveInput`));
    // CDP Unicode insertion checks the textarea's native DOM input path; this
    // deliberately does not claim to exercise a physical IME candidate window.
    for (let n = 0; n < 6; n++) await call('Input.insertText', { text: '你好' });
    await frames(); await saved();
    check('all six native Unicode inserts reach exact source', await evaluate(`${editor}.state.doc.toString()==='# nihao\\n'+'你好'.repeat(6)&&__nativeLiveInput.value==='你好'.repeat(6)`));
    const geometry = await evaluate(`(()=>{const input=__nativeLiveInput,r=input.getBoundingClientRect(),lines=[...document.querySelectorAll('.cm-native-live-slot')].map(l=>l.getBoundingClientRect()),style=getComputedStyle(input);return {input:{x:r.x,y:r.y,width:r.width,height:r.height},lines:lines.map(r=>({x:r.x,y:r.y,width:r.width,height:r.height})),lineHeight:style.lineHeight,font:style.font,scrollTop:input.scrollTop,offset:input.dataset.sourceFrom}})()`);
    save('native-live-geometry', geometry);
    check('native source window aligns with projected source lines', geometry.lines.length > 0 && Math.abs(geometry.input.x - geometry.lines[0].x) <= 2 && Math.abs(geometry.input.width + 4 - geometry.lines[0].width) <= 2 && Math.abs(geometry.input.y - geometry.lines[0].y) <= 2 && Math.abs(geometry.input.height - (geometry.lines.at(-1).y + geometry.lines.at(-1).height - geometry.lines[0].y)) <= 2 && geometry.input.width > 100);
    await evaluate(`${editor}.dispatch({selection:{anchor:0}})`); await frames();
    await key('End', 'End', 35, 2); await frames();
    check('native document navigation escapes a local source window', await evaluate(`${editor}.state.selection.main.head===${editor}.state.doc.length&&__nativeLiveInput.dataset.sourceFrom==='8'`));
    for (const mode of ['源码', '分栏', '即时编辑']) { await button(mode); await frames(); check(`same native input through ${mode}`, await evaluate(`document.querySelector('.markdown-native-input')===__nativeLiveInput&&document.activeElement===__nativeLiveInput`)); }
    await key('Enter', 'Enter', 13); await frames();
    const headingBox = await evaluate(`(()=>{const r=document.querySelector('.cm-live-h1').getBoundingClientRect();return {x:r.x+24,y:r.y+r.height/2}})()`);
    for (const type of ['mousePressed', 'mouseReleased']) await call('Input.dispatchMouseEvent', { type, ...headingBox, button: 'left', clickCount: 1 });
    await frames();
    save('native-live-click-heading', await evaluate(`({source:${editor}.state.doc.toString(),selection:${editor}.state.selection.toJSON(),value:__nativeLiveInput.value,from:__nativeLiveInput.dataset.sourceFrom,to:__nativeLiveInput.dataset.sourceTo,active:document.activeElement?.outerHTML.slice(0,400),inputStyle:__nativeLiveInput.style.cssText,scroll:__nativeLiveInput.scrollTop,parentScroll:${editor}.scrollDOM.scrollTop})`));
    check('clicking rendered heading edits its original native source', await evaluate(`__nativeLiveInput.value==='# nihao'&&document.activeElement===__nativeLiveInput&&__nativeLiveInput.dataset.sourceFrom==='0'`));
    for (let attempt = 0; attempt < 5; attempt++) {
      await evaluate(`${editor}.dispatch({selection:{anchor:${editor}.state.doc.length}});__nativeLiveInput.focus()`); await frames();
      const point = await evaluate(`(()=>{const r=document.querySelector('.cm-live-h1').getBoundingClientRect();return {x:r.x+24,y:r.y+r.height/2}})()`);
      for (const type of ['mousePressed', 'mouseReleased']) await call('Input.dispatchMouseEvent', { type, ...point, button: 'left', clickCount: 1 });
      await frames();
      check(`projected click ${attempt + 1} returns native focus and source`, await evaluate(`__nativeLiveInput.value==='# nihao'&&document.activeElement===__nativeLiveInput&&__nativeLiveInput.dataset.sourceFrom==='0'`));
    }
    await replace('# 拖选标题\n\n当前正文\n\n尾部\n');
    await evaluate(`${editor}.dispatch({selection:{anchor:12}});__nativeLiveInput.focus()`); await frames();
    const drag = await evaluate(`(()=>{const a=__nativeLiveInput.getBoundingClientRect(),b=document.querySelector('.cm-live-h1').getBoundingClientRect();return {start:{x:a.x+20,y:a.y+12},end:{x:b.x+20,y:b.y+b.height/2}}})()`);
    await call('Input.dispatchMouseEvent', { type: 'mousePressed', ...drag.start, button: 'left', clickCount: 1 });
    await call('Input.dispatchMouseEvent', { type: 'mouseMoved', ...drag.end, button: 'left', buttons: 1 });
    await call('Input.dispatchMouseEvent', { type: 'mouseReleased', ...drag.end, button: 'left', clickCount: 1 }); await frames();
    check('native mouse drag selects across projected blocks without editing source', await evaluate(`${editor}.state.selection.main.from<8&&${editor}.state.selection.main.to>=8&&${editor}.state.doc.toString()==='# 拖选标题\\n\\n当前正文\\n\\n尾部\\n'&&__nativeLiveInput.selectionDirection==='backward'`));
    await replace('# nihao\n你好你好你好你好你好你好\n');
    await evaluate(`${editor}.dispatch({selection:{anchor:${editor}.state.doc.length}});__nativeLiveInput.focus()`); await frames();
    fs.writeFileSync(path.join(out, 'native-live-heading.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
    result.nativeSamples = [];
    for (const size of [100_000, 1_048_576]) for (const shape of ['mixed', 'paragraph']) {
      const unit = shape === 'mixed' ? '# Heading\n\n中文 English **正文**。\n\n' : '中文 English 普通长段。';
      const text = unit.repeat(Math.ceil(size / unit.length)).slice(0, size);
      await replace(text); await evaluate(`${editor}.dispatch({selection:{anchor:20}});__nativeLiveInput.focus()`); await frames();
      const startIndex = await evaluate('__t13.samples.length');
      for (let n = 0; n < 24; n++) {
        if (n === 12) await evaluate(`${editor}.dispatch({selection:{anchor:${editor}.state.doc.length}});__nativeLiveInput.focus()`);
        await key('x', 'KeyX', 88); await frames(); await wait(12);
      }
      await saved(); await until(`document.querySelector('.markdown-preview')?.getAttribute('aria-busy')==='false'`); await frames();
      const samples = await evaluate(`__t13.samples.slice(${startIndex})`);
      check(`native live ${size}/${shape} all keys and source windows verified`, samples.length === 24 && samples.every(s => s.visible && s.frame && s.domVerified));
      save(`native-live-${size}-${shape}-layout`, await evaluate(`(()=>{const n=__nativeLiveInput,v=${editor},s=getComputedStyle(n),l=v.contentDOM.querySelector('.cm-native-live-slot'),ls=l&&getComputedStyle(l);return {clientHeight:n.clientHeight,scrollHeight:n.scrollHeight,scrollTop:n.scrollTop,clientWidth:n.clientWidth,scrollWidth:n.scrollWidth,inputStyle:n.style.cssText,wrap:n.wrap,font:s.font,whiteSpace:s.whiteSpace,wordBreak:s.wordBreak,overflowWrap:s.overflowWrap,letterSpacing:s.letterSpacing,line:l?.getBoundingClientRect().toJSON(),lineStyle:ls&&{font:ls.font,whiteSpace:ls.whiteSpace,wordBreak:ls.wordBreak,overflowWrap:ls.overflowWrap},first:v.lineBlockAt(+n.dataset.sourceFrom),last:v.lineBlockAt(+n.dataset.sourceTo),gaps:v.contentDOM.querySelectorAll('.cm-line .cm-gap').length}})()`));
      const caret = await evaluate(`(()=>{const n=__nativeLiveInput,style=getComputedStyle(n),mirror=document.createElement('div');for(const p of ['font','line-height','padding','border','box-sizing','tab-size','overflow-wrap','word-break','white-space','letter-spacing'])mirror.style.setProperty(p,style.getPropertyValue(p));Object.assign(mirror.style,{position:'fixed',visibility:'hidden',top:'0',left:'0',width:n.clientWidth+'px'});const span=document.createElement('span');span.textContent='\\u200b';mirror.append(document.createTextNode(n.value.slice(0,n.selectionEnd)),span,document.createTextNode(n.value.slice(n.selectionEnd)));document.body.append(mirror);const r=n.getBoundingClientRect(),pane=${editor}.scrollDOM.getBoundingClientRect(),top=r.top+span.offsetTop-n.scrollTop,height=span.getBoundingClientRect().height,slot=document.querySelector('.cm-native-live-slot').getBoundingClientRect();mirror.remove();return {top,height,input:r.toJSON(),pane:pane.toJSON(),slot:slot.toJSON(),scrollHeight:n.scrollHeight,scrollTop:n.scrollTop,parentScrollTop:${editor}.scrollDOM.scrollTop}})()`);
      save(`native-live-${size}-${shape}-caret`, caret);
      check(`native live ${size}/${shape} source placeholder matches full native text height`, Math.abs(caret.slot.height - caret.scrollHeight) <= 2);
      check(`native live ${size}/${shape} final caret stays visible`, caret.top >= Math.max(caret.pane.top, caret.input.top) - 2 && caret.top + caret.height <= Math.min(caret.pane.bottom, caret.input.bottom) + 2);
      if (shape === 'mixed') {
        await evaluate(`${editor}.scrollDOM.scrollTop=0`); await frames(); await frames();
        check(`native live ${size} offscreen input does not cover other blocks`, await evaluate(`(()=>{const a=__nativeLiveInput.getBoundingClientRect(),b=${editor}.scrollDOM.getBoundingClientRect();return a.bottom<=b.top||a.top>=b.bottom})()`));
        await evaluate(`${editor}.dispatch({selection:{anchor:${editor}.state.doc.length},scrollIntoView:true})`); await frames(); await frames();
      }
      result.nativeSamples.push({ size, shape, utf16: text.length, utf8: Buffer.byteLength(text), samples, caret }); save('live-progress', result);
    }
    const pageStart = await evaluate(`${editor}.state.selection.main.head`);
    await key('PageUp', 'PageUp', 33); await frames();
    const pageUp = await evaluate(`${editor}.state.selection.main.head`);
    await key('PageDown', 'PageDown', 34); await frames();
    const pageDown = await evaluate(`${editor}.state.selection.main.head`);
    check('native page navigation uses visible pane height in long paragraphs', pageUp < pageStart && pageUp > pageStart - 5000 && pageDown > pageUp);
    await replace(behavior); await saved(); await evaluate('delete window.__nativeLiveInput');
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
