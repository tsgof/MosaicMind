// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { EditorSelection, EditorState, Transaction } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { history, redo, undo, undoDepth } from '@codemirror/commands';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { defaultHighlightStyle, ensureSyntaxTree, syntaxHighlighting } from '@codemirror/language';
import { markdownContent } from '../domain/noteContent';
import { sourceHistory } from './sourceHistory';
import { liveActiveRanges, liveMarkdown, refreshLiveMarkdown, toggleLiveTask, type LiveMarkdownContext } from './markdownLive';
import { managedImageLease } from '../services/resourceResolver';
import type * as MarkdownLinks from '../services/markdownLinks';

vi.mock('../services/resourceResolver', () => ({ managedImageLease: vi.fn(() => vi.fn()) }));
vi.mock('../services/markdownLinks', async importOriginal => ({ ...await importOriginal<typeof MarkdownLinks>(), openMarkdownLink: vi.fn(async () => undefined) }));
const views: EditorView[] = [];
afterEach(() => { views.splice(0).forEach(view => view.destroy()); document.body.replaceChildren(); vi.clearAllMocks(); });
beforeAll(() => {
  const rect = new DOMRect(0, 0, 800, 20);
  Range.prototype.getBoundingClientRect = () => rect;
  Range.prototype.getClientRects = () => ({ 0: rect, length: 1, item: () => rect }) as unknown as DOMRectList;
});
function fixture(doc: string) {
  let current = true, composing = false;
  const context: LiveMarkdownContext = { noteId: 'one', current: () => current, composing: () => composing, notice: vi.fn() };
  const source = sourceHistory(markdownContent(doc));
  const host = document.createElement('div'); document.body.append(host);
  const view = new EditorView({ parent: host, state: EditorState.create({ doc, selection: { anchor: doc.replace(/\r\n/g, '\n').length }, extensions: [
    markdown({ base: markdownLanguage }), syntaxHighlighting(defaultHighlightStyle), history(), source.extensions, EditorState.allowMultipleSelections.of(true), liveMarkdown(context),
  ] }) }); views.push(view);
  ensureSyntaxTree(view.state, view.state.doc.length, 100);
  view.dispatch({ effects: refreshLiveMarkdown.of(null) });
  return { view, source: () => view.state.field(source.source), context, compose: (value: boolean) => { composing = value; }, expire: () => { current = false; } };
}

describe('live Markdown projection on the original CodeMirror document', () => {
  it.each([['---', '---'], ['---', '...'], ['+++', '+++']])('presents %s metadata without delimiters and reveals the complete block for editing (%s)', (opening, closing) => {
    const original = `${opening}\r\ntitle: **原样**\r\nscript: <script>bad()</script>\r\n${closing}\r\n\r\n正文\r\n`;
    const f = fixture(original), { view } = f;
    expect(view.contentDOM.textContent).toContain('文档元数据');
    expect(view.contentDOM.textContent).not.toContain(opening);
    expect(view.contentDOM.textContent).not.toContain(closing);
    expect(view.contentDOM.textContent).toContain('title: **原样**');
    expect(view.dom.querySelector('script, .cm-live-strong')).toBeNull();
    expect(f.source()).toBe(original); expect(undoDepth(view.state)).toBe(0);
    const at = view.state.doc.toString().indexOf('原样');
    view.dispatch({ selection: { anchor: at } });
    expect(view.contentDOM.textContent).not.toContain('文档元数据');
    expect(view.contentDOM.textContent).toContain(opening);
    expect(view.contentDOM.textContent).toContain(closing);
    view.dispatch({ changes: { from: at, to: at + 2, insert: '修改' }, annotations: Transaction.userEvent.of('input.type') });
    expect(f.source()).toBe(original.replace('原样', '修改'));
    undo(view); expect(f.source()).toBe(original);
    redo(view); expect(f.source()).toBe(original.replace('原样', '修改'));
    view.dispatch({ selection: { anchor: view.state.doc.length } });
    expect(view.contentDOM.textContent).toContain('文档元数据');
    expect(view.contentDOM.textContent).not.toContain(opening);
  });
  it('leaves unclosed metadata literal and rebuilds the entire panel after delimiters change', () => {
    const f = fixture('---\ntitle: **原样**\n\n正文\n'), { view } = f;
    expect(view.contentDOM.textContent).toContain('---');
    expect(view.contentDOM.textContent).not.toContain('文档元数据');
    const at = view.state.doc.line(3).from;
    view.dispatch({ changes: { from: at, insert: '---\n' } });
    expect(view.contentDOM.textContent).toContain('文档元数据');
    expect(view.contentDOM.textContent).not.toContain('---');
    view.dispatch({ changes: { from: at, to: at + 3, insert: 'oops' } });
    expect(view.contentDOM.textContent).toContain('---');
    expect(view.contentDOM.textContent).not.toContain('文档元数据');
  });
  it('uses the existing GFM tree, keeps opaque/incomplete syntax and the LF/CRLF/FEFF/UTF-16 distinction', () => {
    const original = '\uFEFF前言 🧩 e\u0301  \r\n\r\n# 标题 **加粗**\r\n\r\n~~删除~~ `代码` [正文](https://example.com)\r\n\r\n- [X] 完成\r\n\r\n```ts\r\n**原样**\r\n```\r\n\r\n*未完成\r\n';
    const f = fixture(original), { view } = f;
    expect(view.dom.querySelector('.cm-live-h1')).not.toBeNull();
    expect(view.dom.querySelector('.cm-live-strong')).not.toBeNull();
    expect(view.dom.querySelector('.cm-live-strike')).not.toBeNull();
    expect(view.dom.querySelector('.cm-live-code')).not.toBeNull();
    expect(view.dom.querySelector('[role="checkbox"]')?.getAttribute('aria-checked')).toBe('true');
    expect(view.dom.querySelector('.cm-live-fence')).not.toBeNull();
    expect(f.source()).toBe(original); expect(undoDepth(view.state)).toBe(0);
    const from = view.state.doc.toString().indexOf('完成');
    view.dispatch({ changes: { from, insert: '🧠e\u0301 ' }, annotations: Transaction.userEvent.of('input.type') });
    expect(f.source()).toBe(original.replace('完成', '🧠e\u0301 完成'));
    undo(view); expect(f.source()).toBe(original); redo(view); expect(f.source()).toBe(original.replace('完成', '🧠e\u0301 完成'));
  });
  it('distinguishes nested bullets across ordered lists without changing source or history', () => {
    const original = '1. 一级有序\n   - 二级无序\n     1. 三级有序\n        - 四级无序\n          - 五级无序\n\n末尾\n';
    const f = fixture(original), { view } = f;
    const markers = () => [...view.dom.querySelectorAll('.cm-live-bullet')].map(node => node.textContent);
    expect(markers()).toEqual(['◦', '▪', '•']);
    expect(f.source()).toBe(original);
    expect(undoDepth(view.state)).toBe(0);
    view.dispatch({ selection: { anchor: original.indexOf('四级') } });
    expect(view.contentDOM.textContent).toContain('- 四级无序');
    view.dispatch({ selection: { anchor: view.state.doc.length } });
    expect(markers()).toEqual(['◦', '▪', '•']);
    expect(f.source()).toBe(original);
    expect(undoDepth(view.state)).toBe(0);
  });
  it('renders inactive GFM tables as cells and restores raw table source when selected', () => {
    const original = '| 链接文字 | 列 2 | 奥术大\n| --- | :---: | ---: |\n| 内容 | **内容** | 大 |\n\n';
    const f = fixture(original), { view } = f;
    expect(view.dom.querySelectorAll('.cm-live-table-cell')).toHaveLength(6);
    expect(view.dom.querySelectorAll('.cm-live-table-row')).toHaveLength(2);
    const rows = [...view.dom.querySelectorAll<HTMLElement>('.cm-live-table-row')];
    expect(rows.every(row => row.querySelectorAll('.cm-live-table-cell').length === 3)).toBe(true);
    expect(view.dom.querySelector('.cm-live-table-separator')).not.toBeNull();
    expect(view.dom.querySelectorAll('.cm-live-table-delimiter')).toHaveLength(7);
    const cell = view.state.doc.toString().indexOf('内容');
    view.dispatch({ selection: { anchor: cell } });
    expect(view.dom.querySelector('.cm-live-table-row')).toBeNull();
    expect(view.contentDOM.textContent).toContain('| 链接文字 | 列 2 | 奥术大');
    expect(view.contentDOM.textContent).toContain('| --- | :---: | ---: |');
    expect(view.contentDOM.textContent).toContain('**内容**');
    expect(f.source()).toBe(original);
  });
  it('keeps formatted table contents inside one aligned cell per column', () => {
    const original = '| 左 | 中 | 右 | 默认 |\n| :--- | :---: | ---: | --- |\n| **粗体** | `a\\|b` | [链接](https://example.com) | ~~删除~~ |\n| 前 **粗体** 后 | b | c | d |\n\n';
    const f = fixture(original), { view } = f;
    const rows = [...view.dom.querySelectorAll('.cm-live-table-row')];
    expect(rows).toHaveLength(3);
    for (const row of rows) {
      expect(row.querySelectorAll(':scope > .cm-live-table-cell')).toHaveLength(4);
      expect([...row.querySelectorAll<HTMLElement>(':scope > .cm-live-table-cell')].map(cell => cell.style.textAlign)).toEqual(['left', 'center', 'right', 'left']);
      expect([...row.childNodes].filter(node => node.nodeType === Node.TEXT_NODE).every(node => !node.textContent)).toBe(true);
    }
    const formatted = rows[1]!.querySelectorAll(':scope > .cm-live-table-cell');
    expect(formatted[0]!.querySelector('.cm-live-strong')?.textContent).toBe('粗体');
    expect(formatted[1]!.querySelector('.cm-live-code')?.textContent).toBe('a|b');
    expect(formatted[2]!.querySelector('.cm-live-link')?.textContent).toBe('链接');
    expect(formatted[3]!.querySelector('.cm-live-strike')?.textContent).toBe('删除');
    expect(f.source()).toBe(original); expect(undoDepth(view.state)).toBe(0);
    view.dispatch({ selection: { anchor: original.indexOf('粗体') } });
    expect(view.dom.querySelector('.cm-live-table-row')).toBeNull();
    expect(view.contentDOM.textContent).toContain('`a\\|b`');
    view.dispatch({ selection: { anchor: view.state.doc.length } });
    expect(view.dom.querySelectorAll('.cm-live-table-row > .cm-live-table-cell')).toHaveLength(12);
    expect(f.source()).toBe(original); expect(undoDepth(view.state)).toBe(0);
    const from = original.indexOf('粗体');
    view.dispatch({ selection: { anchor: from }, changes: { from, to: from + 2, insert: '修改' }, annotations: Transaction.userEvent.of('input.type') });
    expect(f.source()).toBe(original.replace('粗体', '修改'));
    undo(view); expect(f.source()).toBe(original);
    redo(view); expect(f.source()).toBe(original.replace('粗体', '修改'));
    view.dispatch({ selection: { anchor: view.state.doc.length } });
    expect(view.dom.querySelectorAll('.cm-live-table-row')[1]!.querySelector('.cm-live-strong')?.textContent).toBe('修改');
  });
  it('reveals every selected structure for reverse/multiple/cross-block ranges and leaves blank EOF accessible', () => {
    const f = fixture('# h **b**\n\n> outer\n> - inner *e*\n\n- [ ] one\n\n```\nx\n```\n\n\n');
    const { view } = f;
    view.dispatch({ selection: EditorSelection.create([EditorSelection.range(8, 2), EditorSelection.range(14, 28), EditorSelection.cursor(view.state.doc.length)]) });
    const ranges = liveActiveRanges(view.state);
    expect(ranges.some(r => r.from === 0 && r.to >= 9)).toBe(true);
    expect(ranges.some(r => r.from <= 11 && r.to >= 30)).toBe(true);
    expect(view.contentDOM.textContent).toContain('**b**');
    expect(view.contentDOM.textContent).toContain('*e*');
    expect(view.state.selection.ranges.at(-1)?.head).toBe(view.state.doc.length);
    expect(undoDepth(view.state)).toBe(0);
  });
  it('toggles exactly one GFM marker with one undo and refuses stale, readonly, expired or composing actions', () => {
    const original = '前 🧩\r\n\r\n- [ ] 第一\r\n- [X] 第二\r\n\r\n';
    const f = fixture(original), { view } = f;
    const from = view.state.doc.toString().indexOf('[ ]');
    const target = { from, to: from + 3, token: '[ ]', doc: view.state.doc };
    f.compose(true); expect(toggleLiveTask(view, target, f.context)).toBe(false); f.compose(false);
    expect(toggleLiveTask(view, target, f.context)).toBe(true);
    expect(f.source()).toBe(original.replace('[ ]', '[x]')); expect(undoDepth(view.state)).toBe(1);
    expect(toggleLiveTask(view, target, f.context)).toBe(false);
    undo(view); expect(f.source()).toBe(original); redo(view); expect(f.source()).toBe(original.replace('[ ]', '[x]'));
    f.expire(); expect(toggleLiveTask(view, { ...target, token: '[x]', doc: view.state.doc }, f.context)).toBe(false);
    const plain = fixture('`[ ]`\n\n');
    expect(toggleLiveTask(plain.view, { from: 1, to: 4, token: '[ ]', doc: plain.view.state.doc }, plain.context)).toBe(false);
    const frozen = new EditorView({ state: EditorState.create({ doc: '- [ ] item', extensions: [markdown(), EditorState.readOnly.of(true)] }) }); views.push(frozen);
    expect(toggleLiveTask(frozen, { from: 2, to: 5, token: '[ ]', doc: frozen.state.doc }, f.context)).toBe(false);
  });
  it('keeps task clicks on the current DOM mapping after a preceding edit without moving the selection', () => {
    const f = fixture('- [ ] a\n- [ ] b\n\n');
    f.view.dispatch({ changes: { from: 0, insert: 'prefix\n\n' } });
    const selection = f.view.state.selection;
    const buttons = f.view.dom.querySelectorAll<HTMLButtonElement>('[role="checkbox"]');
    expect(buttons.length).toBe(2); buttons[1]!.click();
    expect(f.source()).toBe('prefix\n\n- [ ] a\n- [x] b\n\n'); expect(f.view.state.selection.eq(selection)).toBe(true);
    const retained = buttons[1]!; undo(f.view); f.view.dispatch({ changes: { from: 0, to: f.view.state.doc.length, insert: 'new\n\n' } }); retained.click();
    expect(f.source()).toBe('new\n\n');
  });
  it('returns widget keyboard focus to the same editor after replacing the checked marker', () => {
    const f = fixture('- [ ] task\n\n');
    const button = f.view.dom.querySelector<HTMLButtonElement>('.cm-live-task')!; button.focus(); button.click();
    expect(document.activeElement).toBe(f.view.contentDOM); expect(f.source()).toBe('- [x] task\n\n');
    undo(f.view); expect(f.source()).toBe('- [ ] task\n\n');
  });
  it('freezes projection during composition and updates only after the host commit guard settles', async () => {
    const f = fixture('**old**\n\n'); const before = Number(f.view.dom.dataset.liveUpdateMs);
    f.compose(true); f.view.dispatch({ changes: { from: 2, to: 5, insert: '你好' }, selection: { anchor: 4 } });
    expect(Number(f.view.dom.dataset.liveUpdateMs)).toBe(before);
    expect(f.source()).toBe('**你好**\n\n'); f.compose(false);
    await vi.waitFor(() => expect(f.view.contentDOM.textContent).toContain('**你好**'));
  });
  it('bounds viewport projection on a large document and does not allocate full source snapshots per widget', () => {
    const f = fixture(('# head\n\n**text** and *italic*\n\n- [ ] task\n\n').repeat(5000));
    expect(Number(f.view.dom.dataset.liveDecorations)).toBeLessThan(5000);
    expect(Number(f.view.dom.dataset.liveWidgets)).toBeLessThan(400);
    const before = f.view.dom.querySelector('.cm-live-strong');
    f.view.dispatch({ selection: { anchor: 1 } });
    expect(f.view.dom.querySelector('.cm-live-strong')).toBe(before);
  });
  it('keeps metadata and unsupported HTML raw instead of interpreting their contents as editable rich blocks', () => {
    const source = '---\n# metadata **raw**\n---\n\n<script>**raw**</script>\n\n**正文**\n\n';
    const f = fixture(source);
    expect(f.view.contentDOM.textContent).toContain('# metadata **raw**');
    expect(f.view.contentDOM.textContent).toContain('<script>**raw**</script>');
    expect(f.source()).toBe(source); expect(f.view.dom.querySelector('script')).toBeNull();
  });
  it('uses only authorized managed image leases, enters source at the original position, and releases on removal', () => {
    const id = '00000000-0000-4000-8000-000000000001';
    const f = fixture(`![中文](mosaicmind-resource:${id})\n\n![remote](https://example.com/a.png)\n\n`);
    expect(managedImageLease).toHaveBeenCalledTimes(1); expect(managedImageLease).toHaveBeenCalledWith('one', id, expect.any(Function), expect.any(Function));
    const release = vi.mocked(managedImageLease).mock.results[0]!.value;
    const edit = f.view.dom.querySelector<HTMLButtonElement>('.cm-live-image button')!; edit.click();
    expect(f.view.state.selection.main.head).toBe(0); expect(f.view.contentDOM.textContent).toContain('![中文]'); expect(release).toHaveBeenCalledTimes(1);
    f.view.dispatch({ selection: { anchor: f.view.state.doc.length } });
    expect(managedImageLease).toHaveBeenCalledTimes(2);
    f.view.destroy(); views.splice(views.indexOf(f.view), 1);
    expect(vi.mocked(managedImageLease).mock.results[1]!.value).toHaveBeenCalledTimes(1);
  });
});
