// Real WebView viewport acceptance check. Set MOSAICMIND_CDP_PORT to the Tauri WebView CDP port.
import fs from 'node:fs';
import process from 'node:process';

const port = Number(process.env.MOSAICMIND_CDP_PORT ?? 19421);
const devUrl = process.env.MOSAICMIND_DEV_URL ?? 'http://127.0.0.1:1420';
const width = Number(process.env.MOSAICMIND_VIEWPORT_WIDTH ?? 390);
const height = Number(process.env.MOSAICMIND_VIEWPORT_HEIGHT ?? 844);
const tabs = ['文档', '思维导图', '知识画布', '实体导图', '知识图谱', '时间线'];
const cdpRequestTimeoutMs = Number(process.env.MOSAICMIND_CDP_TIMEOUT_MS ?? 8000);
const cdpRetryCount = Number(process.env.MOSAICMIND_CDP_RETRIES ?? 2);
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const output = process.argv[2];
let currentPhase = 'connecting';
const failWithEvidence = error => {
  if (output) {
    try {
      fs.writeFileSync(`${output}.error.json`, JSON.stringify({
        phase: currentPhase,
        message: error instanceof Error ? error.message : String(error),
        viewport: process.env.MOSAICMIND_VIEWPORT_WIDTH ?? String(width),
        timestamp: new Date().toISOString(),
      }, null, 2));
    } catch { /* preserve the original failure when evidence cannot be written */ }
  }
  process.exitCode = 1;
  setTimeout(() => process.exit(1), 0);
};
process.on('uncaughtException', error => failWithEvidence(error));
process.on('unhandledRejection', error => failWithEvidence(error));
const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
const target = targets.find(item => item.type === 'page' && item.url.startsWith(devUrl));
if (!target) throw new Error(`未找到 WebView CDP 页面（端口 ${port}，地址 ${devUrl}）。`);
const socket = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
  socket.onopen = resolve;
  socket.onerror = () => reject(new Error('无法连接 WebView CDP WebSocket。'));
});
let sequence = 0;
const pending = new Map();
socket.onmessage = event => {
  const message = JSON.parse(event.data);
  const request = pending.get(message.id);
  if (!request) return;
  pending.delete(message.id);
  message.error ? request.reject(new Error(JSON.stringify(message.error))) : request.resolve(message.result);
};
socket.onclose = () => {
  for (const request of pending.values()) request.reject(new Error('WebView CDP 连接已关闭。'));
  pending.clear();
};
const call = (method, params = {}, timeoutMs = cdpRequestTimeoutMs) => new Promise((resolve, reject) => {
  if (socket.readyState !== WebSocket.OPEN) { reject(new Error(`CDP WebSocket 未连接，无法调用 ${method}。`)); return; }
  const id = ++sequence;
  const timeout = setTimeout(() => { pending.delete(id); reject(new Error(`CDP 超时: ${method}（${timeoutMs}ms）`)); }, timeoutMs);
  pending.set(id, {
    resolve: value => { clearTimeout(timeout); resolve(value); },
    reject: error => { clearTimeout(timeout); reject(error); },
  });
  try { socket.send(JSON.stringify({ id, method, params })); }
  catch (error) { pending.delete(id); clearTimeout(timeout); reject(error); }
});
const evaluateOnce = async (expression, { awaitPromise = false, timeoutMs = cdpRequestTimeoutMs } = {}) => {
  const response = await call('Runtime.evaluate', { expression, awaitPromise, returnByValue: true }, timeoutMs);
  if (response.exceptionDetails) throw new Error(`页面执行失败: ${JSON.stringify(response.exceptionDetails)}`);
  return response.result?.value;
};
const evaluate = async (expression, options = {}) => {
  let lastError;
  for (let attempt = 0; attempt <= cdpRetryCount; attempt += 1) {
    try { return await evaluateOnce(expression, options); }
    catch (error) {
      lastError = error;
      if (attempt < cdpRetryCount) await sleep(100 * (attempt + 1));
    }
  }
  const summary = expression.replace(/\s+/g, ' ').slice(0, 160);
  throw new Error(`[${currentPhase}] ${lastError instanceof Error ? lastError.message : String(lastError)}；表达式：${summary}`);
};
const waitFor = async (predicate, description, attempts = 80, intervalMs = 100) => {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    if (await evaluate(predicate)) return;
    await sleep(intervalMs);
  }
  throw new Error(description);
};
const waitForStablePage = async tab => {
  await waitFor(`document.querySelector('[role="tab"][aria-selected="true"]')?.textContent.includes(${JSON.stringify(tab)})`, `${tab} 未能完成 DOM 切换。`, 60, 75);
  // React Flow/Sigma can commit a second layout after the tab state changes. Wait for two equal geometry samples and for fonts to settle before measuring hit targets.
  let previous = null;
  let stableSamples = 0;
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const sample = await evaluate(`(() => {
      const root = document.querySelector('.workspace-grid');
      const view = document.querySelector('.main-panel > :last-child');
      const rect = root?.getBoundingClientRect();
      const viewRect = view?.getBoundingClientRect();
      return { root: rect ? [rect.left, rect.top, rect.width, rect.height] : null, view: viewRect ? [viewRect.left, viewRect.top, viewRect.width, viewRect.height] : null, fonts: document.fonts?.status ?? 'unknown' };
    })()`);
    const same = JSON.stringify(sample) === JSON.stringify(previous);
    stableSamples = same ? stableSamples + 1 : 0;
    previous = sample;
    if (stableSamples >= 2 && sample.fonts !== 'loading') return;
    await sleep(50);
  }
  throw new Error(`${tab} 页面布局在切换后未稳定。`);
};
for (let attempt = 0; attempt < 80; attempt += 1) {
  if (await evaluate("!!document.querySelector('.app-shell') && !!document.querySelector('[role=tab]')")) break;
  if (attempt === 79) throw new Error('MosaicMind 页面未在 CDP 超时前完成挂载。');
  await sleep(100);
}
const report = [];
for (const [viewportWidth, viewportHeight] of [[width, height], [320, 568]]) {
  currentPhase = `viewport ${viewportWidth}x${viewportHeight}`;
  console.log(`Checking ${viewportWidth}x${viewportHeight}`);
  await call('Emulation.setDeviceMetricsOverride', { width: viewportWidth, height: viewportHeight, deviceScaleFactor: 1, mobile: false });
  for (const tab of tabs) {
    currentPhase = `${viewportWidth}x${viewportHeight} ${tab} click`;
    console.log(`  ${tab}`);
    const beforeClick = await evaluate(`(() => ({
      selected: document.querySelector('[role="tab"][aria-selected="true"]')?.textContent?.trim() ?? null,
      entities: document.querySelectorAll('.mindmap-node,.sigma-stage .graph-node').length,
      reactFlowNodes: document.querySelectorAll('.react-flow__node').length,
      buttons: document.querySelectorAll('.main-panel button').length,
    }))()`);
    console.log(`    before-click ${JSON.stringify(beforeClick)}`);
    const clickPoint = await evaluate(`(() => {
      const button=[...document.querySelectorAll('[role="tab"]')].find(item => item.textContent.includes(${JSON.stringify(tab)}));
      if (!button) throw new Error('找不到视图标签 ${tab}');
      button.scrollIntoView({block:'nearest',inline:'nearest'});
      const r=button.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) throw new Error('视图标签不可见 ${tab}');
      const x=r.left+r.width/2, y=r.top+r.height/2, hit=document.elementFromPoint(x,y);
      if (!hit || (hit!==button && !button.contains(hit))) throw new Error('视图标签中心被遮挡 ${tab}');
      return { x, y };
    })()`);
    // Dispatch a real WebView pointer click after the DOM hit-test response has
    // completed. Calling button.click() from Runtime.evaluate can run React
    // Flow/Sigma work before CDP has sent the response, starving later probes.
    await call('Input.dispatchMouseEvent', { type: 'mousePressed', button: 'left', clickCount: 1, x: clickPoint.x, y: clickPoint.y });
    await call('Input.dispatchMouseEvent', { type: 'mouseReleased', button: 'left', clickCount: 1, x: clickPoint.x, y: clickPoint.y });
    currentPhase = `${viewportWidth}x${viewportHeight} ${tab} stable`;
    await waitForStablePage(tab);
    currentPhase = `${viewportWidth}x${viewportHeight} ${tab} geometry`;
    const geometry = await evaluate(`(() => {
      const root=document.querySelector('.workspace-grid');
      // Tabs are measured and clicked separately above. A narrow viewport may
      // intentionally scroll the tab strip horizontally, so content-control
      // boundary checks exclude those tab buttons while retaining every other
      // real DOM control.
      const controls=[...document.querySelectorAll('.main-panel button:not([role="tab"]),.main-panel select,.main-panel input:not([type="hidden"]),.inspector-actions button')];
      const visible=controls.filter(item => { const style=getComputedStyle(item); return style.display!=='none' && style.visibility!=='hidden' && Number(style.opacity)!==0 && item.getClientRects().length>0; });
      const rootRect=root?.getBoundingClientRect();
      const measured=visible.map(item => {
        const r=item.getBoundingClientRect();
        const currentRoot=document.querySelector('.workspace-grid')?.getBoundingClientRect();
        const points=[[.5,.5],[.08,.08],[.92,.08],[.08,.92],[.92,.92]].map(([x,y]) => { const hit=document.elementFromPoint(r.left+r.width*x,r.top+r.height*y); return !!hit&&(hit===item||item.contains(hit)); });
        return { rect:r.toJSON(), root:currentRoot?.toJSON(), tag:item.tagName.toLowerCase(), disabled:item.matches(':disabled'), hits:points, label:item.getAttribute('aria-label')||item.textContent?.trim()||'' };
      });
      // Diagnostics for horizontal overflow: list visible in-flow elements whose
      // right edge exceeds the visual viewport, so failures name the culprit.
      const wide=[...document.querySelectorAll('body *')].filter(el => {
        const st=getComputedStyle(el);
        if (st.display==='none' || st.visibility==='hidden' || st.position==='fixed') return false;
        const r=el.getBoundingClientRect();
        return r.width>0 && r.right > document.documentElement.clientWidth + 1;
      }).slice(0, 40).map(el => {
        const r=el.getBoundingClientRect();
        return { tag:el.tagName.toLowerCase(), cls:typeof el.className==='string'?el.className.slice(0,80):'', id:el.id||'', left:Math.round(r.left), right:Math.round(r.right), width:Math.round(r.width), label:(el.getAttribute('aria-label')||el.getAttribute('title')||el.textContent||'').trim().replace(/\s+/g,' ').slice(0,24), text:(el.textContent||'').trim().replace(/\s+/g,' ').slice(0,40) };
      });
      return { view:${JSON.stringify(tab)}, scrollWidth:document.documentElement.scrollWidth, clientWidth:document.documentElement.clientWidth, root:rootRect?.toJSON(), controls:measured, wide };
    })()`);
    const horizontalOverflow = geometry.scrollWidth > geometry.clientWidth + 1;
    const controlsBad = geometry.controls.some(item => !item.disabled && (item.hits.some(hit => !hit) || item.rect.width < 24 || item.rect.height < (item.tag === 'input' ? 18 : 24) || (item.root && (item.rect.left < item.root.left - 1 || item.rect.right > item.root.right + 1 || item.rect.top < item.root.top - 1 || item.rect.bottom > item.root.bottom + 1))));
    currentPhase = `${viewportWidth}x${viewportHeight} ${tab} assertions`;
    const tabSelected = await evaluate(`document.querySelector('[role="tab"][aria-selected="true"]')?.textContent.includes(${JSON.stringify(tab)})`);
    if (horizontalOverflow) throw new Error(`${tab} 在 ${viewportWidth}px 存在横向溢出: ${geometry.scrollWidth} > ${geometry.clientWidth}；超宽元素: ${JSON.stringify(geometry.wide)}`);
    if (!tabSelected) throw new Error(`${tab} 在 ${viewportWidth}px 未能切换或视图不可点击。`);
    if (controlsBad) throw new Error(`${tab} 在 ${viewportWidth}px 存在遮挡或不可点击控件: ${JSON.stringify(geometry.controls)}`);
    report.push({ ...geometry, width: viewportWidth, height: viewportHeight, passed: true });
  }
}
if (output) fs.writeFileSync(output, JSON.stringify({ width, height, report }, null, 2));
console.log(JSON.stringify({ width, height, report }));
await call('Emulation.clearDeviceMetricsOverride');
socket.close();
