import type { CherryEditorPanelModel as Model } from '/src/editor/cherry/CherryEditorPanel';
import { queryMarkdownLinks, planMarkdownLink } from '/src/application/markdownLinkActions';
import { queryMarkdownTables } from '/src/editor/markdownTables';
import { queryMarkdownImages } from '/src/editor/markdownImages';
import { externalMarkdownUrl } from '/src/services/markdownLinks';
import { focusMarkdownInput, nativeMarkdownElement } from '/src/editor/markdownInputFocus';

export const busy = (m: Model) =>
  !!(m.composing.current || m.view.current?.compositionStarted || m.store.getState().session?.composing);
export const focus = (m: Model) => {
  if (m.mode === 'preview') m.pane.current?.focus();
  else if (m.view.current) focusMarkdownInput(m.view.current);
};
export function snap(m: Model) {
  const v = m.view.current,
    s = m.store.getState().session;
  if (!v || !s || s.draft.content.format !== 'markdown') return null;
  return {
    v,
    id: s.sessionId,
    version: s.localVersion,
    doc: v.state.doc,
    sel: v.state.selection,
    top: v.scrollDOM.scrollTop,
    mode: m.mode,
  };
}
export type Snap = ReturnType<typeof snap>;
export function valid(m: Model, t: Snap, checkSel = true) {
  const now = snap(m),
    native = now && nativeMarkdownElement(now.v);
  if (
    document.querySelector('dialog[open],[aria-modal=true]') ||
    m.store.getState().closing ||
    m.tableOpen !== null ||
    m.imageOpen !== null
  )
    return false;
  if (
    checkSel &&
    native &&
    now &&
    (native.selectionStart !== now.sel.main.from || native.selectionEnd !== now.sel.main.to)
  )
    return false;
  return !!(
    t &&
    now &&
    !busy(m) &&
    !m.disabled &&
    now.id === t.id &&
    now.version === t.version &&
    now.v === t.v &&
    now.doc === t.doc &&
    now.mode === t.mode &&
    (!checkSel || now.sel.eq(t.sel))
  );
}
export function target(m: Model) {
  const s = m.store.getState().session,
    v = m.view.current;
  if (!v || s?.draft.content.format !== 'markdown') return { kind: '段落' };
  const { source } = s.draft.content,
    r = v.state.selection.main;
  // Fixture uses LF. Refuse ambiguous mapping instead of guessing an offset.
  if (source.length > 262144 || source.includes('\r') || v.state.selection.ranges.length !== 1)
    return { kind: '不支持' };
  const line = v.state.doc.lineAt(r.head).text;
  if (/\[|\|/.test(line)) {
    const contains = (o: { from: number; to: number }) => o.from <= r.from && r.head < o.to && r.to <= o.to;
    const link = queryMarkdownLinks(source).find(contains);
    if (link) return { kind: '链接', link };
    if (queryMarkdownImages(source).some(contains)) return { kind: '图片' };
    if (queryMarkdownTables(source).some(contains)) return { kind: '表格' };
  }
  return { kind: !r.empty ? '选中文字' : source ? '段落' : '空段落' };
}
export function applyLink(m: Model, url: string) {
  const t = target(m),
    v = m.view.current,
    s = m.store.getState().session;
  if (!v || s?.draft.content.format !== 'markdown' || !m.canEdit.current || busy(m)) throw Error('当前不能修改。');
  const { source } = s.draft.content,
    r = v.state.selection.main;
  const normalized = externalMarkdownUrl(url);
  if (!normalized) throw Error('请填写无凭据的 HTTP 或 HTTPS 地址。');
  if (source.includes('\r')) throw Error('此实验仅支持 LF；未更改正文。');
  let patches;
  if (t.link)
    patches = planMarkdownLink({ source, linkFrom: t.link.from, action: { kind: 'set', url: normalized } });
  else {
    const label = source.slice(r.from, r.to);
    if (!label || /[\r\n\[\]\\]/.test(label)) throw Error('请选择单行普通文字。');
    const insert = `[${label}](<${normalized.replaceAll('&', '&amp;').replaceAll('>', '%3E')}>)`;
    const next = source.slice(0, r.from) + insert + source.slice(r.to);
    if (!queryMarkdownLinks(next).some((o) => o.from === r.from && o.to === r.from + insert.length))
      throw Error('此处不能建立独立链接。');
    patches = [{ from: r.from, to: r.to, expected: label, insert }];
  }
  if (!m.tablePatch.current?.(patches)) throw Error('快照已过期，未修改。');
}
// No picker, actual file, permission or disk receipt is manufactured outside this synthetic fixture.
export function offerSample(m: Model) {
  const s = m.store.getState().session;
  if (!s || !m.canEdit.current || busy(m)) return;
  const id = '11111111-1111-4111-8111-111111111111',
    receipt = { id, noteId: s.noteId, assetId: id, name: '合成示意图.png', image: true };
  m.store
    .getState()
    .resourceTasks.setState({
      phase: 'results',
      visible: true,
      target: { noteId: s.noteId, sessionId: s.sessionId, projectId: null, title: '写入协议复核（合成）' },
      items: [{ id, token: id, name: receipt.name, size: 12, bytes: 12, status: '就绪', receipt }],
    });
}
