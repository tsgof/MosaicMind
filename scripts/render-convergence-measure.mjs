import fs from 'node:fs';
import path from 'node:path';

export const percentile = (values, q) => [...values].sort((a, b) => a - b)[Math.ceil(values.length * q) - 1];
const frames = page => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));

export async function prepareConvergence(page) {
  await page.evaluate(() => window.mountPersistentVectorEditors());
  await page.locator('#vector-editor-fixture .note-list-item').first().waitFor();
  await page.evaluate(async () => {
    const s = window.vectorPersistentEditors;
    s.comparison = [];
    for (const size of [2000, 100000, 1048576]) for (const paragraphs of [true, false]) {
      if (size === 2000 && !paragraphs) continue;
      // ASCII means exact UTF-8 bytes, with a common prefix and varied line tails.
      const text = paragraphs ? Array.from({ length: Math.ceil(size / 80) }, (_, i) => `AB line ${i} abcdefghijklmnopqrstuvwxyz 0123456789 repeated content for comparison.\n`).join('').slice(0, size) : 'AB single abcdefghijklmnopqrstuvwxyz 0123456789 '.repeat(Math.ceil(size / 40)).slice(0, size);
      const note = await s.repository.create({ title: `AB ${size} ${paragraphs ? 'multi' : 'single'}`, content: { ...s.notes.small.content, source: text } });
      s.comparison.push({ note, text, size, paragraphs });
    }
    await s.store.getState().setProjectId(null);
    window.abLongTasks = [];
    new PerformanceObserver(list => window.abLongTasks.push(...list.getEntries().map(e => ({ start: e.startTime, duration: e.duration })))).observe({ type: 'longtask', buffered: true });
  });
  const host = page.locator('#vector-editor-fixture');
  const cases = await page.evaluate(() => window.vectorPersistentEditors.comparison.map(({ note, size, paragraphs }) => ({ title: note.title, size, paragraphs })));
  return { host, cases };
}

export async function measureConvergence(page, out, data, check) {
  const { host, cases } = await prepareConvergence(page);
  for (const inputMode of ['standard', 'compatible']) {
    await host.getByRole('button', { name: '设置', exact: true }).click();
    await host.getByRole('dialog', { name: '工作台设置' }).getByRole('combobox').first().selectOption(inputMode);
    await host.getByRole('button', { name: '关闭设置', exact: true }).click();
    for (const c of cases) {
      console.log(`A/B ${data.variant} ${inputMode} ${c.title}`);
      const result = { ...c, inputMode, hotOpen: [], input: [], selection: [], scroll: [], mode: [], zoom: [] };
      data.operations.push(result);
      for (let repeat = 0; repeat < 3; repeat++) {
        await host.getByRole('button', { name: 'SVG Legacy', exact: true }).click();
        await host.locator('.tiptap').waitFor();
        const start = performance.now();
        await host.getByRole('button', { name: c.title, exact: true }).click();
        await host.locator(inputMode === 'standard' ? '.cm-content' : '.markdown-native-input').waitFor();
        await frames(page);
        result.hotOpen.push(performance.now() - start);
      }
      await host.getByRole('button', { name: '源码', exact: true }).click();
      const editor = inputMode === 'standard' ? host.locator('.cm-content') : host.locator('.markdown-native-input');
      await editor.waitFor();
      await editor.focus();
      await page.keyboard.press('Control+Home');
      await editor.evaluate(node => {
        window.abWitness = node; window.abSamples = [];
        window.abInput = () => { const start = performance.now(); requestAnimationFrame(() => requestAnimationFrame(() => window.abSamples.push(performance.now() - start))); };
        node.addEventListener('beforeinput', window.abInput, true);
      });
      for (let n = 1; n <= 12; n++) {
        await page.keyboard.insertText('x');
        await page.waitForFunction(count => window.abSamples.length >= count, n);
      }
      result.input = await editor.evaluate(node => { node.removeEventListener('beforeinput', window.abInput, true); return window.abSamples; });
      check(`${inputMode} ${c.title}: exact input and same session`, await page.evaluate(title => {
        const s = window.vectorPersistentEditors, c = s.comparison.find(c => c.note.title === title);
        return s.store.getState().draft.content.source === 'x'.repeat(12) + c.text && window.abWitness.isConnected;
      }, c.title));
      await page.keyboard.press('Control+s');
      await page.waitForFunction(() => window.vectorPersistentEditors.store.getState().saveStatus === 'saved');
      check(`${inputMode} ${c.title}: SQLite revision and exact saved source`, await page.evaluate(async title => {
        const s = window.vectorPersistentEditors, c = s.comparison.find(c => c.note.title === title), saved = await s.repository.get(c.note.id);
        return saved.revision > 1 && saved.content.source === s.store.getState().draft.content.source;
      }, c.title));
      for (let n = 0; n < 6; n++) {
        let start = performance.now(); await page.keyboard.press('Shift+ArrowRight'); await frames(page); result.selection.push(performance.now() - start);
        start = performance.now(); await page.keyboard.press(n % 2 ? 'Control+Home' : 'Control+End'); await frames(page); result.scroll.push(performance.now() - start);
      }
      for (let n = 0; n < 3; n++) {
        let start = performance.now(); await host.getByRole('button', { name: '阅读预览', exact: true }).click();
        await host.locator('.markdown-preview-body').waitFor(); await frames(page); result.mode.push(performance.now() - start);
        start = performance.now(); await page.evaluate(() => { document.documentElement.style.zoom = '1.25'; }); await frames(page); result.zoom.push(performance.now() - start);
        await page.evaluate(() => { document.documentElement.style.zoom = ''; });
        await host.getByRole('button', { name: '阅读预览', exact: true }).click(); await editor.waitFor();
      }
      check(`${inputMode} ${c.title}: mode retains editor instance`, await editor.evaluate(node => node === window.abWitness));
      const undoStart = performance.now();
      result.undoSteps = 0;
      while (result.undoSteps < 12 && !await page.evaluate(title => { const s = window.vectorPersistentEditors; return s.store.getState().draft.content.source === s.comparison.find(c => c.note.title === title).text; }, c.title)) {
        await host.getByRole('button', { name: '撤销编辑', exact: true }).click();
        await frames(page); result.undoSteps++;
      }
      check(`${inputMode} ${c.title}: native history restores exact original`, await page.evaluate(title => { const s = window.vectorPersistentEditors; return s.store.getState().draft.content.source === s.comparison.find(c => c.note.title === title).text; }, c.title));
      result.undoMs = performance.now() - undoStart;
      result.summary = Object.fromEntries(['hotOpen', 'input', 'selection', 'scroll', 'mode', 'zoom'].map(key => [key, { n: result[key].length, p50: percentile(result[key], .5), p95: percentile(result[key], .95) }]));
      // Preserve baseline failures as data, never silently widen the existing gates.
      result.gates = { input100k50ms: c.size !== 100000 || result.summary.input.p95 <= 50, open1m2000ms: c.size !== 1048576 || result.summary.hotOpen.p95 <= 2000 };
      await page.screenshot({ path: path.join(out, `${inputMode}-${c.size}-${c.paragraphs ? 'multi' : 'single'}.png`) });
      fs.writeFileSync(path.join(out, 'measure-progress.json'), JSON.stringify(data, null, 2));
    }
  }
  data.longTasks = await page.evaluate(() => window.abLongTasks);
  data.heapBytes = await page.evaluate(() => performance.memory?.usedJSHeapSize);
  await page.evaluate(() => window.unmountPersistentVectorEditors());
  await measureGraphConvergence(page, out, data, check);
}

export async function measureGraphConvergence(page, out, data, check) {
  data.graphs = [];
  for (const size of [200, 480, 1000]) {
    console.log(`A/B ${data.variant} graph ${size}`);
    await page.evaluate(() => window.mountVectorGraph());
    // GraphView deliberately initializes after 2s. Finish that real lifecycle
    // before seeding; otherwise its timer resets the measured paged neighborhood.
    await page.locator('#vector-graph-fixture .svg-graph-node').first().waitFor();
    const start = performance.now();
    await page.evaluate(size => window.vectorGraph.grow(size), size);
    const graphHost = page.locator('#vector-graph-fixture');
    let pages = 0;
    while (await graphHost.getByRole('button', { name: '继续加载邻近关系', exact: true }).count()) {
      await graphHost.getByRole('button', { name: '继续加载邻近关系', exact: true }).click();
      await page.waitForFunction(() => !window.vectorGraph.store.getState().loading);
      pages++;
      const error = await page.evaluate(() => window.vectorGraph.store.getState().error);
      if (error) { data.graphLimit = { requested: size, pages, error }; break; }
      if (pages > 100) throw Error('Graph pagination made no bounded progress');
    }
    if (data.graphLimit?.requested === size) {
      data.graphLimit.loaded = await page.evaluate(() => window.vectorGraph.store.getState().neighborhood.entities.length);
      await page.screenshot({ path: path.join(out, `graph-${size}-limit.png`) });
      await page.evaluate(() => window.unmountVectorGraph());
      continue;
    }
    await page.waitForFunction(size => document.querySelectorAll('#vector-graph-fixture .svg-graph-node').length === size, size);
    await frames(page);
    const graph = graphHost.locator('.svg-knowledge-graph');
    const record = { requested: size, pages, seedAndOpenMs: performance.now() - start, samples: [] };
    record.entities = await graph.locator('.svg-graph-node').count();
    const point = await graph.evaluate(svg => {
      const b = svg.getBoundingClientRect();
      for (let y = b.top + 50; y < b.bottom - 50; y += 40) for (let x = b.left + 50; x < b.right - 50; x += 40) {
        const hit = document.elementFromPoint(x, y);
        if (hit?.closest('.svg-knowledge-graph') === svg && !hit.closest('.svg-graph-node')) return { x, y };
      }
      throw Error('No actual SVG background available for pan');
    });
    await page.evaluate(() => {
      window.abGraphSamples = [];
      window.abGraphMove = event => { if (!event.target.closest('#vector-graph-fixture')) return; const t = performance.now(); requestAnimationFrame(() => requestAnimationFrame(() => window.abGraphSamples.push(performance.now() - t))); };
      document.addEventListener('pointermove', window.abGraphMove, true);
    });
    await page.mouse.move(point.x, point.y); await page.mouse.down();
    await page.evaluate(() => { window.abGraphSamples = []; });
    for (let i = 1; i <= 12; i++) {
      await page.mouse.move(point.x + i * 2, point.y + i);
      await page.waitForFunction(n => window.abGraphSamples.length >= n, i);
    }
    await page.mouse.up(); record.samples = await page.evaluate(() => { document.removeEventListener('pointermove', window.abGraphMove, true); return window.abGraphSamples; });
    record.p50 = percentile(record.samples, .5); record.p95 = percentile(record.samples, .95);
    record.domainEntities = await page.evaluate(() => window.vectorGraph.store.getState().neighborhood.entities.length);
    data.graphs.push(record);
    check(`graph ${size}: domain and visible entity counts agree`, record.entities === size && record.domainEntities === size);
    const stage = graphHost.locator('.graph-stage');
    const painted = await stage.screenshot();
    await graph.locator('.svg-graph-nodes,.svg-graph-edges,.svg-graph-labels').evaluateAll(nodes => nodes.forEach(n => { n.style.visibility = 'hidden'; }));
    check(`graph ${size}: hiding SVG changes actual pixels`, !painted.equals(await stage.screenshot()));
    await graph.locator('.svg-graph-nodes,.svg-graph-edges,.svg-graph-labels').evaluateAll(nodes => nodes.forEach(n => { n.style.visibility = ''; }));
    await page.screenshot({ path: path.join(out, `graph-${size}.png`) });
    await page.evaluate(() => window.unmountVectorGraph());
    fs.writeFileSync(path.join(out, 'measure-progress.json'), JSON.stringify(data, null, 2));
  }
}
