// Production desktop/CDP suite. No real IME, physical DPI or screen-reader pass is inferred.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fixtures, fixtureVersion, targets } from './mindmap-fixtures.mjs';
const [out, appId, phase, port, pidText] = process.argv.slice(2),
  pid = Number(pidText);
if (!/^com\.mosaicmind\.releasesmoke\.mindmap20261022\.run\d{14}$/.test(appId) || !pid)
  throw Error('Exact synthetic identity required');
const save = (name, v) => fs.writeFileSync(path.join(out, name + '.json'), JSON.stringify(v, null, 2));
const read = (name) => JSON.parse(fs.readFileSync(path.join(out, name + '.json'), 'utf8').replace(/^\uFEFF/, ''));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let target;
for (let i = 0; i < 250; i++) {
  try {
    target = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(
      (t) => t.type === 'page' && /^https?:\/\/tauri\.localhost\//.test(t.url),
    );
  } catch {}
  if (target) break;
  await wait(100);
}
if (!target) throw Error('Production WebView unavailable');
const socket = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r, j) => {
  socket.onopen = r;
  socket.onerror = j;
});
let sequence = 0;
const pending = new Map(),
  exceptions = [];
let traceEvents = [],
  tracingComplete = false;
socket.onmessage = (e) => {
  const m = JSON.parse(e.data),
    p = pending.get(m.id);
  if (p) {
    pending.delete(m.id);
    clearTimeout(p.timer);
    m.error ? p.reject(Error(JSON.stringify(m.error))) : p.resolve(m.result);
  }
  if (m.method === 'Runtime.exceptionThrown') exceptions.push(m.params);
  if (m.method === 'Tracing.dataCollected') traceEvents.push(...m.params.value);
  if (m.method === 'Tracing.tracingComplete') tracingComplete = true;
};
const call = (method, params = {}) =>
  new Promise((resolve, reject) => {
    const id = ++sequence,
      timer = setTimeout(() => {
        pending.delete(id);
        reject(Error('CDP timeout ' + method));
      }, 90000);
    pending.set(id, { resolve, reject, timer });
    socket.send(JSON.stringify({ id, method, params }));
  });
const evaluate = async (expression) => {
  const r = await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw Error(JSON.stringify(r.exceptionDetails));
  return r.result?.value;
};
const invoke = (name, args = {}) =>
  evaluate(`window.__TAURI_INTERNALS__.invoke(${JSON.stringify(name)},${JSON.stringify(args)})`);
const rows = (query, values = []) => invoke('plugin:sql|select', { db: 'sqlite:mosaicmind.db', query, values });
const until = async (expression) => {
  const start = Date.now();
  while (Date.now() - start < 60000) {
    if (await evaluate(expression)) return;
    await wait(40);
  }
  throw Error('Timed out: ' + expression);
};
const checks = [];
const check = (name, ok, detail) => {
  checks.push({ name, passed: !!ok, detail });
  save(phase + '-checks', checks);
  if (!ok) throw Error(name);
};
const button = (label) =>
  `[...document.querySelectorAll('.map-workbench button')].find(n=>(n.getAttribute('aria-label')===${JSON.stringify(label)}||n.textContent.trim()===${JSON.stringify(label)})&&n.getBoundingClientRect().width&&!n.disabled)`;
const click = async (label) => {
  await until(`!!(${button(label)})`);
  return evaluate(`(${button(label)}).click()`);
};
const settle = `!document.querySelector('.map-layout-state')`;
const paint = `await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))`;
const measure = (action, condition = 'true') =>
  evaluate(
    `(async()=>{const start=performance.now();${action};while(true){if(performance.now()-start>60000)throw Error('UI settle timeout');if(${condition}){${paint};if(${condition})break;}await new Promise(requestAnimationFrame);}return performance.now()-start;})()`,
  );
const input = async (selector, text) => {
  await until(`!!document.querySelector(${JSON.stringify(selector)})`);
  await evaluate(`{const e=document.querySelector(${JSON.stringify(selector)});e.focus();e.select();}`);
  await call('Input.insertText', { text });
};
const key = async (key, code, keyCode, modifiers = 0) => {
  await call('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode: keyCode, modifiers });
  await call('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: keyCode, modifiers });
};
const canvas = () => evaluate(`document.querySelector('.map-canvas').focus()`);
const saved = () => until(`document.querySelector('[data-map-save]')?.dataset.mapSave==='saved'`);
const rootSelector = (d) => `.react-flow__node[data-id="${d.rootId}"]`;
const select = async (d) => {
  await click('定位中心主题');
  await until(`!!document.querySelector(${JSON.stringify(rootSelector(d))})`);
  await evaluate(`document.querySelector(${JSON.stringify(rootSelector(d))}).click()`);
};
const setSelect = (label, value) =>
  `{const e=document.querySelector('[aria-label="${label}"]');Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event('change',{bubbles:true}));}`;
const chooseFormat = async (value) => {
  const index = ['mosaicmap', 'png', 'jpeg', 'webp', 'svg', 'pdf'].indexOf(value);
  if (index < 0) throw Error('Unknown export format');
  await evaluate(`document.querySelector('[aria-label="导出格式"]').focus()`);
  await key('Home', 'Home', 36);
  for (let i = 0; i < index; i++) await key('ArrowDown', 'ArrowDown', 40);
  await until(`document.querySelector('[aria-label="导出格式"]')?.value===${JSON.stringify(value)}`);
  await evaluate(`(async()=>{${paint}})()`);
};
const open = async (d) => {
  if (await evaluate(`!!(${button('显示导图列表')})`)) await click('显示导图列表');
  await input('[aria-label="搜索导图"]', d.title);
  const row = `[...document.querySelectorAll('.map-library-row > button:first-child')].find(n=>n.querySelector('strong')?.textContent===${JSON.stringify(d.title)})`;
  await until(`!!(${row})`);
  return measure(`(${row}).click()`, `!!document.querySelector(${JSON.stringify(rootSelector(d))})&&${settle}`);
};
const close = async () => {
  await canvas();
  await key('w', 'KeyW', 87, 2);
  await until(`!document.querySelector('.map-canvas')`);
};
const shot = async (name) =>
  fs.writeFileSync(
    path.join(out, name + '.png'),
    Buffer.from((await call('Page.captureScreenshot', { format: 'png' })).data, 'base64'),
  );
const commit = async (document) => {
  const existing = await invoke('mindmap_load', { mapId: document.id });
  const value = {
      operationId: crypto.randomUUID(),
      mapId: document.id,
      sessionId: crypto.randomUUID(),
      localVersion: 0,
      expectedRevision: existing?.revision ?? 0,
      kind: existing ? 'save' : 'create',
      snapshot: document,
    },
    request = JSON.stringify(value),
    requestHash = crypto.createHash('sha256').update(request).digest('hex');
  return invoke('mindmap_commit', { request, requestHash });
};
const processSample = () =>
  JSON.parse(
    execFileSync(
      'powershell',
      [
        '-NoProfile',
        '-Command',
        `$all=Get-CimInstance Win32_Process;$ids=@(${pid});do{$next=@($all|Where-Object{$ids -contains $_.ParentProcessId -and $ids -notcontains $_.ProcessId}|Select-Object -ExpandProperty ProcessId);$ids+=@($next)}while($next.Count);@($ids|ForEach-Object{$taskId=$_;$c=$all|Where-Object ProcessId -eq $taskId;try{$p=Get-Process -Id $taskId -ErrorAction Stop;@{pid=$taskId;parentId=$c.ParentProcessId;exe=$p.Path;startedAt=$p.StartTime.ToString('o');privateBytes=$p.PrivateMemorySize64;workingSet=$p.WorkingSet64;commandLine=$c.CommandLine;available=$true}}catch{@{pid=$taskId;available=$false;reason='exited or inaccessible'}}})|ConvertTo-Json -Depth 4`,
      ],
      { encoding: 'utf8' },
    ).replace(/^\uFEFF/, ''),
  );
const results = [],
  memory = [];
try {
  await call('Runtime.enable');
  await call('Page.enable');
  await until(`!!document.querySelector('.app-shell')`);
  const env = await invoke('draft_recovery_environment'),
    launch = read(phase + '-launch'),
    machine = read('machine');
  const observed = JSON.parse(
    execFileSync(
      'powershell',
      [
        '-NoProfile',
        '-Command',
        `Get-Process -Id ${pid}|Select-Object Id,Path,@{Name='startedAt';Expression={$_.StartTime.ToString('o')}}|ConvertTo-Json`,
      ],
      { encoding: 'utf8' },
    ),
  );
  check(
    'PID EXE StartTime appId and storage verified before writes',
    observed.Path === launch.executable &&
      Date.parse(observed.startedAt) === Date.parse(launch.startedAt) &&
      env.appId === appId &&
      env.pid === pid &&
      env.database.toLowerCase() === machine.database.toLowerCase() &&
      (await invoke('plugin:app|identifier')) === appId,
    { env, launch, observed },
  );
  check(
    'SQLite connection is isolated',
    (await rows('PRAGMA database_list')).some(
      (r) => path.resolve(r.file).toLowerCase() === path.resolve(env.database).toLowerCase(),
    ),
  );
  save(phase + '-identity', { ...env, verified: true, executable: launch.executable, startedAt: launch.startedAt });
  save('startup', {
    controllerObservedReadyMs: Date.now() - Date.parse(launch.startedAt),
    rendererNavigationObservedReadyMs: await evaluate('performance.now()'),
    note: 'Observed upper bounds include driver startup and polling; map cold-open measurements start at the actual library row dispatch.',
  });
  save('targets', targets);
  const data = fixtures();
  save('fixture-manifest', {
    fixtureVersion,
    maps: data.map(({ key, sha256, document: d }) => ({
      key,
      sha256,
      id: d.id,
      topics: d.topics.length,
      relationships: d.relationships.length,
      bytes: Buffer.byteLength(JSON.stringify(d)),
    })),
  });
  for (const { key, document: d } of data) {
    fs.writeFileSync(
      path.join(out, 'fixture-' + key + '.mosaicmap'),
      JSON.stringify({ format: 'mosaicmind-mindmap', formatVersion: 1, document: d }),
    );
    await commit(d);
    await invoke('mindmap_view', {
      mapId: d.id,
      state: { viewport: { x: 300, y: 240, zoom: 1 }, selection: [], outline: false, inspector: true },
      clearRecent: false,
      projectId: null,
    });
  }
  await evaluate(
    `(()=>{window.__desktop={longTasks:[],layouts:[],workers:{created:0,terminated:0,active:0},inputs:[],keys:[]};const state=window.__desktop;const Original=window.Worker;window.Worker=class extends Original{constructor(...args){super(...args);state.workers.created++;state.workers.active++;this.addEventListener('message',e=>{if(e.data?.result?.measurementVersion!==undefined)state.layouts.push({time:performance.now(),workerMs:e.data.result.elapsed,mapId:e.data.result.mapId,localVersion:e.data.result.localVersion,topics:e.data.result.positions.length})});}terminate(){if(!this.__ended){this.__ended=true;state.workers.terminated++;state.workers.active--;}return super.terminate();}};state.observer=new PerformanceObserver(list=>{for(const e of list.getEntries())state.longTasks.push({start:e.startTime,duration:e.duration});});state.observer.observe({type:'longtask'});document.addEventListener('input',e=>{if(!e.target.matches('[aria-label="编辑主题文字"]'))return;const start=performance.now();requestAnimationFrame(()=>requestAnimationFrame(()=>state.inputs.push({start,ms:performance.now()-start,trusted:e.isTrusted,inputType:e.inputType})));},true);})()`,
  );
  await evaluate(`[...document.querySelectorAll('[role="tab"]')].find(n=>n.textContent==='思维导图').click()`);
  const anchor = data.find((f) => f.key === 'anchor').document;
  await open(anchor);
  await close();
  if (phase === 'profile') {
    // Deliberately separate from natural/performance acceptance: profiler overhead applies.
    for (const keyName of ['large', 'relations']) {
      const d = data.find((f) => f.key === keyName).document;
      await open(d);
      await select(d);
      await canvas();
      await key('F2', 'F2', 113);
      await until(`!!document.querySelector('[aria-label="编辑主题文字"]')`);
      await call('Profiler.enable');
      traceEvents = [];
      tracingComplete = false;
      await call('Tracing.start', { categories: 'devtools.timeline,blink,cc', transferMode: 'ReportEvents' });
      await call('Profiler.start');
      for (let i = 0; i < 8; i++) {
        await call('Input.insertText', { text: '性能剖析中文' });
        await evaluate(`(async()=>{${paint}})()`);
      }
      save('profile-' + keyName, (await call('Profiler.stop')).profile);
      await call('Tracing.end');
      while (!tracingComplete) await wait(50);
      save('trace-' + keyName, traceEvents);
      await call('Profiler.disable');
      const experiments = [];
      for (const css of [
        '',
        '.react-flow__edge-relationship path{stroke-dasharray:none!important}',
        '.react-flow__edge-relationship{display:none!important}',
      ]) {
        if (!(await evaluate(`!!document.querySelector('[aria-label="编辑主题文字"]')`))) {
          await canvas();
          await key('F2', 'F2', 113);
          await until(`!!document.querySelector('[aria-label="编辑主题文字"]')`);
        }
        await evaluate(
          `{document.getElementById('diagnostic-style')?.remove();const e=document.createElement('style');e.id='diagnostic-style';e.textContent=${JSON.stringify(css)};document.head.append(e);window.__desktop.inputs=[];}`,
        );
        for (let i = 0; i < 8; i++) {
          await call('Input.insertText', { text: '诊断' });
          await evaluate(`(async()=>{${paint}})()`);
        }
        experiments.push({ css, inputs: await evaluate('window.__desktop.inputs') });
      }
      save('raster-experiment-' + keyName, experiments);
      await evaluate(`document.getElementById('diagnostic-style')?.remove()`);
      await evaluate(`document.querySelector('[aria-label="编辑主题文字"]').blur()`);
      await saved();
      await close();
    }
  } else {
    if (phase !== 'export-only') {
      for (const { key: keyName, document: d } of data.filter((f) => f.key !== 'anchor')) {
        console.log('Measuring ' + keyName);
        const row = {
          key: keyName,
          topics: d.topics.length,
          relationships: d.relationships.length,
          inputMethod: 'CDP Input.insertText, not real IME',
          actionMethod: 'renderer synthetic dispatch unless explicitly CDP pointer/key',
          samples: {},
        };
        results.push(row);
        save('measurements', results);
        const segment = await evaluate('performance.now()');
        row.coldOpenMs = await open(d);
        row.coldLayoutDisplay = await evaluate(`document.querySelector('.map-layout-time')?.textContent`);
        await select(d);
        await canvas();
        await key('F2', 'F2', 113);
        await until(`!!document.querySelector('[aria-label="编辑主题文字"]')`);
        await evaluate(`window.__desktop.inputs=[]`);
        if (phase === 'trace-suite' && ['large', 'relations'].includes(keyName)) {
          traceEvents = [];
          tracingComplete = false;
          await call('Tracing.start', {
            categories: 'devtools.timeline,blink,cc,gpu,viz',
            transferMode: 'ReportEvents',
          });
          await call('Profiler.enable');
          await call('Profiler.start');
        }
        for (let i = 0; i < 20; i++) {
          await call('Input.insertText', { text: '中文' + i });
          await evaluate(`(async()=>{${paint}})()`);
        }
        row.samples.input = await evaluate('window.__desktop.inputs');
        check('20 actual input events recorded ' + keyName, row.samples.input.length === 20);
        if (phase === 'trace-suite' && ['large', 'relations'].includes(keyName)) {
          save('profile-' + keyName, (await call('Profiler.stop')).profile);
          await call('Profiler.disable');
          await call('Tracing.end');
          while (!tracingComplete) await wait(50);
          save('trace-' + keyName, traceEvents);
        }
        row.confirmEditMs = await measure(
          `document.querySelector('[aria-label="编辑主题文字"]').blur()`,
          `${settle}&&!document.querySelector('[aria-label="编辑主题文字"]')`,
        );
        await saved();
        row.samples.add = [];
        await select(d);
        await canvas();
        for (let i = 0; i < 8; i++) {
          const action =
            i === 0
              ? `document.querySelector('.map-canvas').dispatchEvent(new KeyboardEvent('keydown',{key:'Insert',code:'Insert',bubbles:true}))`
              : `document.querySelector('[aria-label="编辑主题文字"]').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',code:'Enter',bubbles:true}))`;
          row.samples.add.push(
            await measure(action, `!!document.querySelector('[aria-label="编辑主题文字"]')&&${settle}`),
          );
          await call('Input.insertText', { text: '连续新增 ' + i });
        }
        await measure(`document.querySelector('[aria-label="编辑主题文字"]').blur()`, settle);
        await saved();
        await select(d);
        row.samples.fold = [];
        for (let i = 0; i < 12; i++) {
          if (!(await evaluate(`!!(${button('折叠 / 展开')})`))) await click('导图更多操作');
          row.samples.fold.push(await measure(`(${button('折叠 / 展开')}).click()`, settle));
        }
        row.samples.undo = [];
        row.samples.redo = [];
        for (let i = 0; i < 6; i++) {
          row.samples.undo.push(await measure(`(${button('撤销')}).click()`, settle));
          row.samples.redo.push(await measure(`(${button('重做')}).click()`, settle));
        }
        await saved();
        await canvas();
        await key('F2', 'F2', 113);
        await call('Input.insertText', { text: '保存协调器中文样本' });
        row.manualSaveMs = await measure(
          `document.querySelector('[aria-label="编辑主题文字"]').blur();document.querySelector('.map-canvas').dispatchEvent(new KeyboardEvent('keydown',{key:'s',code:'KeyS',ctrlKey:true,bubbles:true}))`,
          `document.querySelector('[data-map-save]')?.dataset.mapSave==='saved'&&${settle}`,
        );
        row.graphSearch = {
          status: 'not-implemented',
          note: '搜索导图 is library title filtering, not in-map search; center and outline location are measured separately.',
        };
        row.centerMs = await measure(`(${button('定位中心主题')}).click()`);
        row.outlineOpenMs = await measure(
          `(${button('切换大纲')}).click()`,
          `!!document.querySelector('[role="treeitem"]')`,
        );
        await evaluate(`document.querySelector('[role="tree"]').focus()`);
        row.outlineEndMs = await measure(
          `document.querySelector('[role="tree"]').dispatchEvent(new KeyboardEvent('keydown',{key:'End',code:'End',bubbles:true}))`,
          `!!document.querySelector('[role="tree"]').getAttribute('aria-activedescendant')`,
        );
        row.outline = {
          dom: await evaluate(
            `({rows:document.querySelectorAll('[role="treeitem"]').length,active:document.querySelector('[role="tree"]').getAttribute('aria-activedescendant'),selected:document.querySelector('[aria-selected="true"][role="treeitem"]')?.textContent})`,
          ),
        };
        await click('切换画布');
        await select(d);
        // Real layout switch through UI; preserve positions before free-layout pointer interaction.
        row.freeLayoutMs = await measure(setSelect('导图布局', 'free'), settle);
        await click('定位中心主题');
        row.samples.drag = [];
        row.samples.marquee = [];
        for (let i = 0; i < 5; i++) {
          await saved();
          const beforeDrag = (await invoke('mindmap_load', { mapId: d.id })).document.topics.find(
            (t) => t.id === d.rootId,
          );
          const box = await evaluate(
              `document.querySelector(${JSON.stringify(rootSelector(d))}).getBoundingClientRect().toJSON()`,
            ),
            start = performance.now();
          await call('Input.dispatchMouseEvent', {
            type: 'mousePressed',
            x: box.x + box.width / 2,
            y: box.y + box.height / 2,
            button: 'left',
            buttons: 1,
            clickCount: 1,
          });
          for (let step = 1; step <= 5; step++)
            await call('Input.dispatchMouseEvent', {
              type: 'mouseMoved',
              x: box.x + box.width / 2 + step * 3,
              y: box.y + box.height / 2 + step * 2,
              buttons: 1,
            });
          await call('Input.dispatchMouseEvent', {
            type: 'mouseReleased',
            x: box.x + box.width / 2 + 15,
            y: box.y + box.height / 2 + 10,
            button: 'left',
            buttons: 0,
            clickCount: 1,
          });
          await evaluate(`(async()=>{while(!(${settle}))await new Promise(requestAnimationFrame);${paint}})()`);
          row.samples.drag.push({
            controllerWallMs: performance.now() - start,
            method: 'CDP pointer trajectory + DOM settle; includes IPC',
          });
          await saved();
          const afterDrag = (await invoke('mindmap_load', { mapId: d.id })).document.topics.find(
            (t) => t.id === d.rootId,
          );
          row.samples.drag.at(-1).persistedDelta = { x: afterDrag.x - beforeDrag.x, y: afterDrag.y - beforeDrag.y };
          check(
            'drag persisted coordinates ' + keyName + '/' + i,
            afterDrag.x !== beforeDrag.x || afterDrag.y !== beforeDrag.y,
          );
        }
        const area = await evaluate(`document.querySelector('.map-canvas').getBoundingClientRect().toJSON()`);
        for (let i = 0; i < 5; i++) {
          const start = performance.now();
          await call('Input.dispatchMouseEvent', {
            type: 'mousePressed',
            x: area.x + 20,
            y: area.y + 20,
            button: 'left',
            buttons: 1,
            clickCount: 1,
          });
          for (let step = 1; step <= 8; step++) {
            await call('Input.dispatchMouseEvent', {
              type: 'mouseMoved',
              x: area.x + 20 + ((area.width - 45) * step) / 8,
              y: area.y + 20 + ((area.height - 65) * step) / 8,
              buttons: 1,
            });
            await evaluate(`new Promise(requestAnimationFrame)`);
          }
          await call('Input.dispatchMouseEvent', {
            type: 'mouseReleased',
            x: area.x + area.width - 25,
            y: area.y + area.height - 45,
            button: 'left',
            buttons: 0,
            clickCount: 1,
          });
          await evaluate(`(async()=>{${paint}})()`);
          row.samples.marquee.push({
            controllerWallMs: performance.now() - start,
            selected: await evaluate(`document.querySelectorAll('.react-flow__node.selected').length`),
          });
          check('marquee selected topics ' + keyName + '/' + i, row.samples.marquee.at(-1).selected > 0);
        }
        await chooseFormat('svg');
        row.exportSvgMs = await measure(
          `(${button('导出')}).click()`,
          `!!document.querySelector('.map-export-preview img')&&!(${button('使用此结果选择位置')})?.disabled`,
        );
        await shot('export-' + keyName);
        await click('关闭导出预览');
        await chooseFormat('pdf');
        row.exportPdf = {};
        const startPdf = performance.now();
        await click('导出');
        await until(
          `!!document.querySelector('.map-export-preview img')||!!document.querySelector('.map-export-preview [role="alert"]')`,
        );
        row.exportPdf = {
          controllerWallMs: performance.now() - startPdf,
          status: await evaluate(
            `!!document.querySelector('.map-export-preview img')?'generated':document.querySelector('.map-export-preview [role="alert"]')?.textContent`,
          ),
        };
        await click('关闭导出预览');
        await saved();
        row.workerSamples = await evaluate(`window.__desktop.layouts.filter(x=>x.time>=${segment})`);
        row.longTasks = await evaluate(`window.__desktop.longTasks.filter(x=>x.start>=${segment})`);
        row.heapNatural = await call('Runtime.getHeapUsage');
        row.dom = await evaluate(
          `({nodes:document.querySelectorAll('.react-flow__node').length,edges:document.querySelectorAll('.react-flow__edge').length,total:document.querySelectorAll('*').length})`,
        );
        memory.push({ key: keyName, stage: 'after-actions', heap: row.heapNatural, processes: processSample() });
        save('natural-memory', memory);
        save('measurements', results);
        const other = anchor;
        row.switchAwayMs = await open(other);
        row.switchBackMs = await open(d);
        row.closeMapMs = await measure(
          `document.querySelector('.map-canvas').focus();document.querySelector('.map-canvas').dispatchEvent(new KeyboardEvent('keydown',{key:'w',code:'KeyW',ctrlKey:true,bubbles:true}))`,
          `!document.querySelector('.map-canvas')`,
        );
        row.warmReopenMs = await open(d);
        await close();
        save('measurements', results);
      }
      // Repeated same-map open/close after all histories have warmed; never force GC.
      const large = data.find((x) => x.key === 'large').document;
      for (let cycle = 0; cycle < targets.trend.cycles; cycle++) {
        const opened = await open(large);
        await close();
        await wait(1000);
        memory.push({
          cycle,
          stage: 'closed-cycle',
          openMs: opened,
          heap: await call('Runtime.getHeapUsage'),
          domCounters: await call('Memory.getDOMCounters'),
          workers: await evaluate('window.__desktop.workers'),
          dom: await evaluate(
            `({nodes:document.querySelectorAll('.react-flow__node').length,all:document.querySelectorAll('*').length})`,
          ),
          processes: processSample(),
        });
        save('natural-memory', memory);
        console.log('Natural memory cycle ' + cycle);
      }
      await open(data.find((f) => f.key === 'small').document);
      save('accessibility-tree', (await call('Accessibility.getFullAXTree')).nodes);
      const a11y = [];
      for (const scale of [1, 1.25, 1.5])
        for (const theme of ['light', 'dark']) {
          await call('Emulation.setDeviceMetricsOverride', {
            width: Math.round(1280 / scale),
            height: Math.round(800 / scale),
            deviceScaleFactor: scale,
            mobile: false,
          });
          await evaluate(`document.documentElement.dataset.theme=${JSON.stringify(theme)}`);
          await evaluate(`(async()=>{${paint}})()`);
          a11y.push({
            scale,
            theme,
            kind: 'CDP viewport/device scale emulation, not Windows DPI',
            geometry: await evaluate(
              `({innerWidth,innerHeight,ratio:devicePixelRatio,scrollWidth:document.documentElement.scrollWidth,canvas:document.querySelector('.map-canvas').getBoundingClientRect().toJSON(),unnamed:[...document.querySelectorAll('.map-workbench button')].filter(e=>e.getBoundingClientRect().width&&!e.getAttribute('aria-label')&&!e.textContent.trim()&&!e.title).length})`,
            ),
          });
          await shot('emulated-' + scale + '-' + theme);
        }
      await call('Emulation.clearDeviceMetricsOverride');
      await click('切换大纲');
      await evaluate(`document.querySelector('[role="tree"]').focus()`);
      await key('End', 'End', 35);
      a11y.push({
        tree: await evaluate(
          `({active:document.querySelector('[role="tree"]').getAttribute('aria-activedescendant'),items:[...document.querySelectorAll('[role="treeitem"]')].map(e=>({name:e.getAttribute('aria-label'),level:e.getAttribute('aria-level'),position:e.getAttribute('aria-posinset'),size:e.getAttribute('aria-setsize'),selected:e.getAttribute('aria-selected')}))})`,
        ),
      });
      await key('F2', 'F2', 113);
      await key('Escape', 'Escape', 27);
      a11y.push({
        afterEscapeFocus: await evaluate(
          `({tag:document.activeElement?.tagName,role:document.activeElement?.getAttribute('role'),name:document.activeElement?.getAttribute('aria-label')})`,
        ),
      });
      await key('F1', 'F1', 112);
      a11y.push({ helpOpened: await evaluate(`!!document.querySelector('dialog[open]')`) });
      if (await evaluate(`!!document.querySelector('dialog[open]')`)) await key('Escape', 'Escape', 27);
      await click('切换画布');
      await canvas();
      const tabPath = [];
      for (const reverse of [false, true]) {
        const visited = new Set();
        for (let step = 0; step < 140; step++) {
          await key('Tab', 'Tab', 9, reverse ? 8 : 0);
          tabPath.push({
            reverse,
            step,
            focus: await evaluate(
              `({index:[...document.querySelectorAll('*')].indexOf(document.activeElement),tag:document.activeElement?.tagName,role:document.activeElement?.getAttribute('role'),name:document.activeElement?.getAttribute('aria-label')||document.activeElement?.textContent?.trim().slice(0,100),inside:!!document.activeElement?.closest('.map-workbench')})`,
            ),
          });
          const index = tabPath.at(-1).focus.index;
          if (visited.has(index)) {
            tabPath.at(-1).cycleCompleted = true;
            break;
          }
          visited.add(index);
        }
      }
      a11y.push({ tabPath, method: 'CDP Tab/Shift+Tab, not human keyboard or screen reader' });
      if (await evaluate(`!!(${button('隐藏导图列表')})`)) await click('隐藏导图列表');
      await canvas();
      await key('o', 'KeyO', 79, 2);
      await evaluate(`(async()=>{${paint}})()`);
      a11y.push({ ctrlOFocus: await evaluate(`document.activeElement?.getAttribute('aria-label')`) });
      await canvas();
      await key('Insert', 'Insert', 45);
      await until(`!!document.querySelector('[aria-label="编辑主题文字"]')`);
      await call('Input.insertText', { text: '自动键盘路径中文主题' });
      await key('Escape', 'Escape', 27);
      await canvas();
      await key('z', 'KeyZ', 90, 2);
      await key('z', 'KeyZ', 90, 10);
      await key('s', 'KeyS', 83, 2);
      await saved();
      a11y.push({
        keyboardAddUndoRedoSave: true,
        status: await evaluate(`document.querySelector('[data-map-save]')?.textContent`),
      });
      save('accessibility', a11y);
      await click('切换大纲');
      save('manual-pending', {
        physicalDpi: ['125%', '150%'],
        input: ['Microsoft Pinyin', 'Baidu IME candidate/composition'],
        screenReaders: ['Narrator or NVDA real operation'],
        notes:
          'No human-operated IME or screen reader acceptance was performed. Emulated viewport, AX tree and CDP keys are automated evidence only.',
      });
      await click('切换画布');
      await saved();
      check('no uncaught renderer exceptions', exceptions.length === 0, exceptions);
      // Diagnostic collection is strictly after all natural/performance samples.
      await close();
      const beforeCollection = { heap: await call('Runtime.getHeapUsage'), dom: await call('Memory.getDOMCounters') };
      await call('HeapProfiler.collectGarbage');
      save('post-gc-diagnostic', {
        kind: 'forced GC diagnostic only; excluded from natural trends',
        before: beforeCollection,
        after: {
          heap: await call('Runtime.getHeapUsage'),
          dom: await call('Memory.getDOMCounters'),
          processes: processSample(),
        },
      });
    }
    // Native publication runs in a separate process/phase. Forced GC is terminal:
    // no subsequent interaction result is used as acceptance evidence in that process.
    // The isolated native fixture selects an audit path; this is not OS-picker timing.
    if (phase === 'export-only') {
      const publication = [];
      for (const { key: keyName, document: d } of data.filter((f) => f.key !== 'anchor')) {
        await open(d);
        await chooseFormat('svg');
        const generatedMs = await measure(
          `(${button('导出')}).click()`,
          `!!document.querySelector('.map-export-preview img')&&!(${button('使用此结果选择位置')})?.disabled`,
        );
        const stageMs = await measure(
          `(${button('使用此结果选择位置')}).click()`,
          `!!document.querySelector('dialog[open]')?.textContent.includes('完整校验通过')`,
        );
        const publishMs = await measure(
          `(${button('确认发布新文件')}).click()`,
          `!document.querySelector('dialog[open]')`,
        );
        const file = path.join(out, 'exported.svg'),
          bytes = fs.readFileSync(file);
        check('native SVG published ' + keyName, bytes.subarray(0, 4).toString() === '<svg');
        const retained = path.join(out, 'published-' + keyName + '.svg');
        fs.renameSync(file, retained);
        publication.push({
          key: keyName,
          generatedMs,
          stageMs,
          publishMs,
          bytes: bytes.length,
          sha256: crypto.createHash('sha256').update(bytes).digest('hex'),
          picker: 'isolated fixture path; actual Windows picker remains manual',
        });
        save('native-export', publication);
        await close();
      }
    }
  }
  save(phase + '-result', {
    completed: true,
    automatedChecksPassed: true,
    acceptance:
      'Assess thresholds, accessibility observations and manual-pending separately; completion is not full acceptance',
    checks,
    exceptions,
    finishedAt: new Date().toISOString(),
  });
  console.log('Desktop suite complete');
} catch (e) {
  save(phase + '-failure', { message: String(e), stack: e.stack, checks, exceptions });
  save(
    phase + '-failure-ui',
    await evaluate(
      `({focus:document.activeElement?.outerHTML?.slice(0,1000),selects:[...document.querySelectorAll('.map-workbench select')].map(e=>({label:e.getAttribute('aria-label'),value:e.value,disabled:e.disabled})),buttons:[...document.querySelectorAll('.map-toolbar-files button')].map(e=>({label:e.getAttribute('aria-label'),disabled:e.disabled})),preview:document.querySelector('.map-export-preview')?.textContent,dialog:document.querySelector('dialog[open]')?.textContent})`,
    ).catch(() => null),
  );
  await shot(phase + '-failure').catch(() => {});
  throw e;
} finally {
  socket.close();
}
