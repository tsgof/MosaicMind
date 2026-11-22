import { writeFileSync } from 'node:fs';
import path from 'node:path';

const title = 'W06 long CRLF fixture';
const paragraphs = (prefix, count) => Array.from({ length: count }, (_, i) => `${prefix} ${i}: long test line with trailing spaces and Chinese 字。  `);
const lines = ['# W06 release gates', '', '## Fold long section', '', ...paragraphs('Hidden row', 1250), '',
  '### W06 deep target', '', 'W06-DEEP-FIND-ONLY  ', '', ...paragraphs('Hidden tail', 120), '',
  '## After long section', '', ...paragraphs('Visible tail', 120), '', '## Final navigation target', '', 'Last paragraph.  ', ''];
const source = lines.join('\r\n');
const normalized = lines.join('\n');
export const gateFilename = `${title}.md`;
export function writeGateFixture(dir) {
  writeFileSync(path.join(dir, gateFilename), Buffer.from('\ufeff' + source), { flag: 'wx' });
}

export async function runGates({ run, waitFor, button, inputMode, mode, shot, file, check, call }) {
  const stored = () => run(async title => {
    const rows = await window.__TAURI_INTERNALS__.invoke('plugin:sql|select', {
      db: 'sqlite:mosaicmind.db', values: [title], query: `SELECT content_json,revision,
      (SELECT count(*) FROM note_versions WHERE note_id=notes.id) AS versions FROM notes WHERE title=? AND deleted_at IS NULL`,
    });
    assertOneOrNone(rows);
    if (!rows.length) return null;
    return { content: JSON.parse(rows[0].content_json), revision: rows[0].revision, versions: rows[0].versions };
    function assertOneOrNone(rows) { if (rows.length > 1) throw new Error('duplicate synthetic import'); }
  }, title);
  const state = () => run(() => {
    const v = document.querySelector('.cm-content').cmTile.root.view, { anchor, head, from, to } = v.state.selection.main;
    const root = v.dom, input = root.querySelector('textarea.markdown-native-input');
    const after = document.querySelector('.markdown-preview-pane');
    const target = [...(after?.querySelectorAll('h2') ?? [])].find(n => n.textContent === 'After long section');
    const box = target?.getBoundingClientRect(), rightTop = after?.getBoundingClientRect().top;
    const position = v.state.doc.toString().indexOf('## After long section');
    const left = position >= 0 ? v.coordsAtPos(position) : null;
    const scroller = v.scrollDOM.getBoundingClientRect();
    return { source: v.state.doc.toString(), anchor, head, selected: v.state.sliceDoc(from, to),
      inputSelection: input?.value.slice(input.selectionStart, input.selectionEnd),
      focus: document.activeElement === (input ?? v.contentDOM),
      folds: root.querySelectorAll('.cm-foldPlaceholder').length,
      hiddenLeft: !v.contentDOM.innerText.includes('W06-DEEP-FIND-ONLY'),
      visibleRight: after?.textContent.includes('W06-DEEP-FIND-ONLY') ?? false,
      previewHeadings: [...(after?.querySelectorAll('h1,h2,h3') ?? [])].map(n => n.textContent), previewTail: after?.textContent.slice(-120),
      leftTop: left ? left.top - scroller.top : null, rightTop: box ? box.top - rightTop : null,
      leftScroll: v.scrollDOM.scrollTop, rightScroll: after?.scrollTop,
      viewportWidth: innerWidth };
  });
  const select = (anchor, head = anchor) => run((anchor, head) => {
    const v = document.querySelector('.cm-content').cmTile.root.view;
    v.dispatch({ selection: { anchor, head }, scrollIntoView: true });
    (v.dom.querySelector('textarea.markdown-native-input') ?? v.contentDOM).focus({ preventScroll: true });
  }, anchor, head);
  const key = async (key, code, windowsVirtualKeyCode, modifiers) => {
    for (const type of ['keyDown', 'keyUp']) await call('Input.dispatchKeyEvent', { type, key, code, windowsVirtualKeyCode, modifiers });
  };
  const result = { bytes: Buffer.byteLength(source), lines: lines.length, checks: [] };
  const verify = (label, value, detail) => { result.checks.push({ label, passed: !!value, ...(detail ? { detail } : {}) }); file('release-gates', result); check(label, value); };
  if (!await stored()) {
    await button('读取并预检');
    await waitFor(() => run(() => document.querySelector('dialog')?.innerText.includes('UTF-8 BOM · CRLF')));
    await button('确认导入为工作区副本');
    await waitFor(() => run(() => [...document.querySelectorAll('dialog button')].some(b => b.textContent.trim() === '打开文档')));
    await button('打开文档', 'dialog');
  } else {
    // Re-run only on a previously restored copy of this exact synthetic fixture.
    await run(title => {
      const target = [...document.querySelectorAll('button,[role="tab"]')].find(e => e.getClientRects().length && (e.getAttribute('aria-label') === title || e.textContent.trim() === title));
      target?.click();
    }, title);
  }
  await waitFor(() => run(() => !!document.querySelector('.cm-content')));
  const before = await waitFor(stored);
  verify('real workspace-copy import preserved full CRLF and BOM format', before.content.source === source && before.content.textFormat.eol === 'crlf' && before.content.textFormat.bom);
  await mode('分栏');
  await inputMode('standard');
  const heading = normalized.indexOf('## Fold long section');
  const headingEnd = heading + '## Fold long section'.length;
  const after = normalized.indexOf('## After long section');
  const needle = 'W06-DEEP-FIND-ONLY';
  const needleStart = normalized.indexOf(needle);
  await waitFor(() => run(() => document.querySelector('.markdown-preview')?.getAttribute('aria-busy') === 'false'));
  const ready = await state();
  verify('long source and complete preview are available', ready.visibleRight && ready.source === normalized, { sourceLength: ready.source.length, expectedLength: normalized.length, visibleRight: ready.visibleRight, previewHeadings: ready.previewHeadings, previewTail: ready.previewTail });
  for (const channel of ['standard', 'compatible']) {
    await inputMode(channel);
    await select(headingEnd);
    await key('{', 'BracketLeft', 219, 10);
    await waitFor(async () => (await state()).folds === 1);
    let s = await state();
    verify(`${channel}: keyboard fold on a long chapter leaves focus, caret and full preview intact`, s.focus && s.head === headingEnd && s.source === normalized && s.hiddenLeft && s.visibleRight);
    await key('}', 'BracketRight', 221, 10);
    await waitFor(async () => (await state()).folds === 0);
    s = await state();
    verify(`${channel}: keyboard unfold retains editor focus and caret`, s.focus && s.head === headingEnd);
  }
  await select(headingEnd);
  await key('{', 'BracketLeft', 219, 10);
  await waitFor(async () => (await state()).folds === 1);
  await key('ArrowRight', 'ArrowRight', 39, 8);
  let s = await state();
  verify('compatibility Shift+Arrow crossing the fold reveals the original range', s.folds === 0 && s.selected === '\n' && s.inputSelection === '\n' && s.focus);
  await select(headingEnd);
  await key('{', 'BracketLeft', 219, 10);
  await waitFor(async () => (await state()).folds === 1);
  await key('a', 'KeyA', 65, 2);
  s = await state();
  verify('compatibility Ctrl+A selects every source character and reveals the fold', s.folds === 0 && s.selected === normalized && s.inputSelection === normalized);
  await select(needleStart, needleStart + needle.length);
  // A complete select-all/selection-only sequence must not trigger saves.
  verify('keyboard folds and selection-only actions left SQL revision and version history untouched', JSON.stringify(await stored()) === JSON.stringify(before));
  await select(headingEnd);
  await key('{', 'BracketLeft', 219, 10);
  await waitFor(async () => (await state()).folds === 1);
  await shot('gates-long-fold');
  await run(() => {
    const right = document.querySelector('.markdown-preview-pane');
    right.dispatchEvent(new WheelEvent('wheel', { deltaY: 500, bubbles: true }));
    const h = [...right.querySelectorAll('h2')].find(n => n.textContent === 'After long section');
    right.scrollTop += h.getBoundingClientRect().top - right.getBoundingClientRect().top;
  });
  await waitFor(async () => { const x = await state(); return x.rightScroll > 1000 && x.leftTop !== null && Math.abs(x.leftTop) < 50; });
  s = await state();
  verify('preview scrolling beyond the folded chapter aligns the visible left section without unfolding', s.rightScroll > 1000 && s.leftScroll < 350 && s.folds === 1, { leftScroll: s.leftScroll, rightScroll: s.rightScroll, leftTop: s.leftTop });
  await shot('gates-synced-scroll');
  await run(() => {
    const left = document.querySelector('.cm-scroller');
    left.dispatchEvent(new WheelEvent('wheel', { deltaY: -500, bubbles: true }));
    left.scrollTop = 0;
  });
  await waitFor(async () => (await state()).rightScroll < 350);
  verify('scrolling left source back to the start realigns the full preview', (await state()).folds === 1);
  await button('查找替换');
  await run(needle => {
    const field = document.querySelector('textarea[aria-label="查找文本"]');
    field.focus(); field.value = needle; field.dispatchEvent(new Event('input', { bubbles: true }));
  }, needle);
  await waitFor(() => run(needle => {
    const v = document.querySelector('.cm-content').cmTile.root.view;
    const { from, to } = v.state.selection.main;
    const y = v.coordsAtPos(from)?.top, box = v.scrollDOM.getBoundingClientRect();
    return v.state.sliceDoc(from, to) === needle && typeof y === 'number' && y >= box.top - 1 && y < box.bottom;
  }, needle));
  verify('find reveals and scrolls to exact text more than 1,000 lines into the folded chapter', (await state()).leftScroll > 1000);
  await shot('gates-deep-find');
  await key('Escape', 'Escape', 27, 0);
  await select(headingEnd);
  await key('{', 'BracketLeft', 219, 10);
  await waitFor(async () => (await state()).folds === 1);
  await call('Input.insertText', { text: '改' });
  const edited = source.replace('## Fold long section\r\n', '## Fold long section改\r\n');
  const saved = await waitFor(async () => { const row = await stored(); return row?.content.source === edited && row; });
  verify('editing folded title saves only that title, retaining CRLF and BOM', saved.content.textFormat.eol === 'crlf' && saved.content.textFormat.bom && saved.revision > before.revision);
  await key('z', 'KeyZ', 90, 2);
  const restored = await waitFor(async () => { const row = await stored(); return row?.content.source === source && row; });
  verify('one undo restores exact imported CRLF bytes in the original database path', restored.content.textFormat.bom && restored.revision > saved.revision);
  if (await run(() => document.documentElement.dataset.theme !== 'dark')) await button('切换深色主题');
  const tree = async () => (await call('Accessibility.getFullAXTree')).nodes;
  const axEvidence = {};
  for (const layout of ['源码', '分栏']) {
    await mode(layout);
    for (const channel of ['standard', 'compatible']) {
      await inputMode(channel);
      await select(headingEnd);
      if ((await state()).folds) await key('}', 'BracketRight', 221, 10);
      await waitFor(async () => (await state()).folds === 0);
      const expanded = await tree();
      await key('{', 'BracketLeft', 219, 10);
      await waitFor(async () => (await state()).folds === 1);
      const nodes = await tree();
      const body = nodes.find(node => !node.ignored && node.role?.value === 'textbox' && node.name?.value === '笔记正文' &&
        node.properties?.some(prop => prop.name === 'focused' && prop.value.value === true));
      const status = nodes.find(node => !node.ignored && node.role?.value === 'status' && nodes.some(child =>
        child.parentId === node.nodeId && child.name?.value?.includes('已折叠标题章节')));
      const open = expanded.find(node => !node.ignored && node.role?.value === 'status' && expanded.some(child =>
        child.parentId === node.nodeId && child.name?.value?.includes('已展开标题章节')));
      const shortcuts = body?.properties?.find(prop => prop.name === 'keyshortcuts')?.value.value;
      verify(`${layout}/${channel}: focused accessible textbox advertises fold keys and expansion/collapse statuses`,
        body?.description?.value.includes('折叠章节') && shortcuts?.includes('Control+Shift+[') && status && open);
      axEvidence[`${layout}/${channel}`] = { textbox: { name: body.name, description: body.description, shortcuts },
        fold: status, unfold: open };
    }
    const geometry = await run((layout) => {
      const root = document.querySelector('.markdown-panes');
      const marker = document.querySelector('.cm-foldPlaceholder');
      const right = document.querySelector('.markdown-preview-pane').getBoundingClientRect();
      const box = marker?.getBoundingClientRect();
      return { width: innerWidth, mode: root.dataset.mode, theme: document.documentElement.dataset.theme,
        visibleMarker: !!box && box.x > 0 && box.right <= innerWidth && box.y > 0 && box.bottom <= innerHeight,
        splitVisible: layout !== '分栏' || (right.width > 240 && right.x > 0 && right.right <= innerWidth + 1) };
    }, layout);
    verify(`${layout}: narrow dark workbench shows fold marker and the expected panes`,
      geometry.width <= 820 && geometry.theme === 'dark' && geometry.visibleMarker && geometry.splitVisible, geometry);
    await shot(layout === '源码' ? 'gates-dark-narrow-source' : 'gates-dark-narrow-split');
  }
  file('gates-ax', axEvidence);
}

export async function checkGateIme({ run, waitFor, file, shot, check }, phase) {
  const text = '你好';
  const heading = '## Fold long section';
  const observe = () => run(async (title) => {
    const v = document.querySelector('.cm-content').cmTile.root.view;
    const input = document.querySelector('.markdown-native-input');
    const [row] = await window.__TAURI_INTERNALS__.invoke('plugin:sql|select', {
      db: 'sqlite:mosaicmind.db', values: [title], query: 'SELECT content_json,revision FROM notes WHERE title=? AND deleted_at IS NULL',
    });
    return { normalized: v.state.doc.toString(), stored: JSON.parse(row.content_json), revision: row.revision,
      fold: !!v.dom.querySelector('.cm-foldPlaceholder'), active: input === document.activeElement, input: input?.value, caret: input?.selectionStart,
      offset: window.w06GateHead, before: window.w06GateRevision, log: window.w06GateIme };
  }, title);
  if (phase === 'gate-ime-arm') {
    const record = await observe();
    check('IME retest starts with saved exact CRLF fixture and one folded chapter', record.normalized === normalized && record.stored.source === source && record.fold);
    await run((revision) => {
      const v = document.querySelector('.cm-content').cmTile.root.view;
      v.dispatch({ selection: { anchor: 0 } });
      window.w06GateRevision = revision;
      window.w06GateIme = [];
      const stop = new AbortController();
      window.w06GateImeStop?.abort(); window.w06GateImeStop = stop;
      for (const type of ['compositionstart', 'compositionupdate', 'compositionend', 'input']) v.dom.addEventListener(type, event => {
        if (event.target.matches('.markdown-native-input')) window.w06GateIme.push({ type, data: event.data, trusted: event.isTrusted });
      }, { capture: true, signal: stop.signal });
    }, record.revision);
    return;
  }
  let record = await observe();
  if (phase === 'gate-ime-position') {
    check('real pointer hit the folded title and focused its native input', record.active && record.fold && record.input === heading && record.caret >= 3 && record.caret <= heading.length);
    await run(offset => { window.w06GateHead = offset; }, record.caret);
    return;
  }
  const placed = value => heading.slice(0, record.offset) + value + heading.slice(record.offset);
  const revised = source.replace(heading + '\r\n', placed(text) + '\r\n');
  if (phase === 'gate-ime-pending') {
    check('first real n reaches the CRLF heading; pending pinyin writes neither editor source nor SQLite',
      record.active && record.fold && record.input === placed("ni'hao") && record.normalized === normalized && record.stored.source === source && record.before === record.revision &&
      record.log.some(e => e.type === 'compositionupdate' && e.data === 'n' && e.trusted) && !record.log.some(e => e.type === 'compositionend'));
  } else {
    const expected = phase === 'gate-ime-commit' ? revised : source;
    record = await waitFor(async () => { const value = await observe(); return value.stored.source === expected && value; });
    check(phase === 'gate-ime-commit' ? 'real candidate edits only the folded CRLF title and saves exact source' : 'one real Ctrl+Z restores all original CRLF source and retains fold',
      record.fold && record.normalized === expected.replaceAll('\r\n', '\n') && record.stored.textFormat.bom && record.stored.textFormat.eol === 'crlf' &&
      record.log.some(e => e.type === 'input' && e.data === text && e.trusted) && record.log.some(e => e.type === 'compositionend' && e.data === text));
    await shot(phase);
  }
  file(phase, { revision: record.revision, active: record.active, folded: record.fold, log: record.log });
}
